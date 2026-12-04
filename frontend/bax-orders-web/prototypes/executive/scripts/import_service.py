"""
The «Excel yüklə» button's server side (owner, 2026-10-28): the site's figures change for everyone when the owner
uploads a workbook. Runs in its own container on the QRLog VPS, reachable only through the site's nginx at
/api/import, /api/undo, /api/catalog, /api/approve, /api/history, /api/history/excel and /api/history/restore.

Two steps, so a wrong file is seen before it counts (owner, 2026-10-28):

    POST /import?mode=check   the workbook is read and compared with the current figures — nothing changes
    POST /import              the same workbook applied, if the figures are still those it was checked against
    POST /undo?mode=check     what restoring the figures before the last change would do — nothing changes
    POST /undo                those figures restored; the ones they replace are kept all the same
    POST /catalog?mode=check  an edit made on the site («Mallar»: a price, a new product, a name or category, a
    POST /catalog             product taken out — catalog_edit.py), checked and then applied the same way
    POST /approve             the Rəhbər approves a month's monthly orders, or takes the approval back — with the
                              Rəhbər's code (REHBER_CODE), never without one (owner, 2026-11-02)

Every workbook ever uploaded is kept for good, beside a note of its name, time, lines and years (owner, 2026-11-25):

    GET  /history                     the kept workbooks, newest first, and which one the site's figures came from
    POST /history/excel               one of them as it was uploaded — with the Rəhbər's code: the workbook carries
                                      columns the site never shows («Cavabdeh şəxs»)
    POST /history/restore?mode=check  the site's figures back to one of them, checked and applied as an upload is,
    POST /history/restore             with the Rəhbər's code, and undone by /undo the same way

Approvals live in their own file (approvals.json), so a new workbook or an edit never touches them: each keeps the
amount and lines it approved, and the site shows when a month's figures moved after its approval. A month is keyed by
its year and number («2026-11»); a file from before years came in keyed it by the number alone («11»), which is
2026's, and is read so. An approval taken back stays as a «pending» record: a month with no record is as the program
left it, and the program approved every month up to September 2026.

With IMPORT_KEY set, every request carries it (header X-Import-Key). Empty, the steps are open to anyone who has the
site's address — the owner's choice (2026-10-28) — and the history (100 steps back, every workbook) and the baseline copy kept outside
it are what stands between a visitor and the figures management reads. An apply carries X-Base, the fingerprint of the figures its
check saw: if someone changed them in between, it is refused and checked again. The workbook is read by
import_workbook.convert and refused whole if it does not hang together. Before figures change, the ones they replace
go to the history; nothing else on the server is touched.

    DATA_DIR=/data HISTORY_DIR=/history IMPORT_KEY=… python import_service.py
"""
import datetime
import hashlib
import hmac
import http.server
import json
import os
import re
import sys
import threading
import time
import traceback
import urllib.parse

from catalog_edit import EditError, apply_edit
from import_workbook import LEGACY_YEAR, MONTH_NAMES, WorkbookError, convert

DATA_DIR = os.environ.get('DATA_DIR', '/data')
HISTORY_DIR = os.environ.get('HISTORY_DIR', '/history')
KEY = os.environ.get('IMPORT_KEY', '').encode()  # empty: no key asked (owner, 2026-10-28)
PORT = int(os.environ.get('PORT', '8080'))
DATA_FILE = os.path.join(DATA_DIR, 'real-data.json')
APPROVALS_FILE = os.path.join(DATA_DIR, 'approvals.json')
REHBER_CODE = os.environ.get('REHBER_CODE', '').encode()
REHBER_NAME = os.environ.get('REHBER_NAME', '') or 'Rəhbər'
MAX_BYTES = 25 * 1024 * 1024
KEEP = 100  # history entries kept, by time — every uploaded workbook is kept besides, for good (owner, 2026-11-25)
BAKU = datetime.timezone(datetime.timedelta(hours=4))
BEFORE = '-oncesi.json'  # the figures an import replaced: what an undo restores
WORKBOOK_META = '.meta.json'  # beside a kept workbook: its name as uploaded, when, its lines and years
XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
STAMP = re.compile(r'^(\d{8}T\d{6})(\d{6})-')

lock = threading.Lock()
failures = []  # when a wrong key came, for slowing a guesser down
code_failures = []  # when a wrong Rəhbər code came


def current_bytes():
    try:
        with open(DATA_FILE, 'rb') as current:
            return current.read()
    except FileNotFoundError:
        return b''


def fingerprint(raw):
    return hashlib.sha256(raw).hexdigest() if raw else 'none'


def month_totals(data):
    """Each month's figures by kind, keyed by (year, month); a file from before years came in is all 2026."""
    totals = {}
    for line in data.get('lines', []):
        figure = totals.setdefault((line.get('year', LEGACY_YEAR), line['month']), dict(monthly=0.0, outside=0.0))
        figure[line['type']] += line['amount']
    return {month: {kind: round(value, 2) for kind, value in figure.items()} for month, figure in totals.items()}


def changes(before, after):
    """What the figures would do, month by month and kind by kind: what the Rəhbər would see move."""
    old, new = month_totals(before), month_totals(after)
    moved = []
    for year, month in sorted(set(old) | set(new)):
        for kind in ('monthly', 'outside'):
            a = old.get((year, month), {}).get(kind, 0.0)
            b = new.get((year, month), {}).get(kind, 0.0)
            if abs(a - b) >= 0.005:
                moved.append(dict(year=year, month=month, monthName=f'{MONTH_NAMES[month - 1]} {year}', kind=kind, before=a, after=b))
    return dict(linesBefore=len(before.get('lines', [])), linesAfter=len(after.get('lines', [])), moved=moved)


def version(data):
    meta = data.get('meta', {})
    edits = meta.get('edits', [])
    return dict(source=meta.get('source'), importedAt=meta.get('importedAt'), edits=len(edits), lastEdit=edits[-1] if edits else None)


def replace(source, target):
    """os.replace, patient with a reader that holds the file for a moment (Windows, in development only)."""
    for attempt in range(15):
        try:
            return os.replace(source, target)
        except PermissionError:
            if attempt == 14:
                raise
            time.sleep(0.2)


def write_figures(payload):
    """The new figures in one step: a reader sees the old file or the new one, never half."""
    temporary = DATA_FILE + '.tmp'
    try:
        with open(temporary, 'wb') as out:
            out.write(payload)
        replace(temporary, DATA_FILE)
    except OSError:
        if os.path.exists(temporary):
            os.remove(temporary)
        raise


def keep(name, payload):
    os.makedirs(HISTORY_DIR, exist_ok=True)
    path = os.path.join(HISTORY_DIR, name)
    with open(path, 'wb') as out:
        out.write(payload)
    return path


last_stamp = ['']


def new_stamp(now):
    """A history name no other change has: to the microsecond, and always later than the last one — two changes in
    one second keep both, so an undo never skips one."""
    stamp = f'{now:%Y%m%dT%H%M%S}{now.microsecond:06d}'
    if stamp <= last_stamp[0]:
        stamp = f'{last_stamp[0][:15]}{int(last_stamp[0][15:]) + 1:06d}'
    last_stamp[0] = stamp
    return stamp


def is_workbook(entry):
    """A workbook as it was uploaded — «<stamp>-<name>»; the history's other entries are figures and notes (.json)."""
    return bool(STAMP.match(entry)) and not entry.endswith(('.json', '.geri', '.tmp'))


def prune():
    """The oldest history entries go, but never a workbook or its note: every workbook ever uploaded can be downloaded
    and brought back (owner, 2026-11-25). A failure here is logged — the figures have already changed."""
    try:
        entries = sorted(entry for entry in os.listdir(HISTORY_DIR)
                         if not is_workbook(entry) and not entry.endswith(WORKBOOK_META))
        for old in sorted({entry.split('-', 1)[0] for entry in entries})[:-KEEP]:
            for entry in entries:
                if entry.split('-', 1)[0] == old:
                    os.remove(os.path.join(HISTORY_DIR, entry))
    except OSError:
        traceback.print_exc()


def approval_key(year, month):
    return f'{year}-{month:02d}'


def read_approvals():
    """approvals.json, with a month keyed by its number alone (a file from before years came in) read as 2026's."""
    try:
        with open(APPROVALS_FILE, encoding='utf-8') as current:
            approvals = json.load(current)
    except FileNotFoundError:
        approvals = {}
    months = approvals.get('months', {})
    # The month alone first, so a «YYYY-MM» record of the same month, were both there, wins.
    approvals['months'] = {
        **{approval_key(LEGACY_YEAR, int(key)): value for key, value in months.items() if key.isdigit()},
        **{key: value for key, value in months.items() if not key.isdigit()},
    }
    approvals.setdefault('events', [])
    return approvals


def undo_target():
    """The figures before the last import still standing: the newest «…-oncesi.json» in the history."""
    if not os.path.isdir(HISTORY_DIR):
        return None
    names = sorted(name for name in os.listdir(HISTORY_DIR) if name.endswith(BEFORE))
    return os.path.join(HISTORY_DIR, names[-1]) if names else None


def workbook_note(entry):
    """What was noted beside a workbook when it came in; a workbook from before notes were kept has none."""
    try:
        with open(os.path.join(HISTORY_DIR, entry + WORKBOOK_META), encoding='utf-8') as note:
            return json.load(note)
    except (OSError, ValueError):
        return {}


def workbooks():
    """Every workbook ever uploaded, newest first: when, its name, its size, its lines and years when noted, and
    whether the figures on the site came from it."""
    if not os.path.isdir(HISTORY_DIR):
        return []
    raw = current_bytes()
    meta = json.loads(raw).get('meta', {}) if raw else {}
    found = []
    for entry in sorted(os.listdir(HISTORY_DIR), reverse=True):
        path = os.path.join(HISTORY_DIR, entry)
        if not is_workbook(entry) or not os.path.isfile(path):
            continue
        note = workbook_note(entry)
        stamp = STAMP.match(entry).group(1)
        at = datetime.datetime.strptime(stamp, '%Y%m%dT%H%M%S').replace(tzinfo=BAKU).isoformat(timespec='minutes')
        sha = note.get('sha256')
        if not sha:
            with open(path, 'rb') as workbook:
                sha = hashlib.sha256(workbook.read()).hexdigest()
        found.append(dict(id=entry, file=note.get('file') or entry[STAMP.match(entry).end():], at=note.get('importedAt') or at,
                          size=os.path.getsize(path), lines=note.get('lines'), years=note.get('years'), sha256=sha))
    # The figures on the site came from the newest workbook with their fingerprint (a file uploaded twice is one).
    seen = False
    for item in found:
        sha = item.pop('sha256')
        item['current'] = not seen and bool(meta.get('sha256')) and sha == meta.get('sha256')
        seen = seen or item['current']
        if item['current'] and item['lines'] is None and not meta.get('edits'):
            # A workbook from before notes were kept: the site's figures came from it, unedited, and say its lines and years.
            item['lines'], item['years'] = meta.get('lines'), meta.get('years')
    return found


def workbook_path(entry):
    """The kept workbook by its id, only ever one of the listed ones: no path can be made of it."""
    if not isinstance(entry, str) or os.path.basename(entry) != entry or not is_workbook(entry):
        return None
    path = os.path.join(HISTORY_DIR, entry)
    return path if os.path.isfile(path) else None


class Handler(http.server.BaseHTTPRequestHandler):
    server_version = 'executive-import'
    sys_version = ''

    def reply(self, status, body):
        payload = json.dumps(body, ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(payload)))
        self.send_header('Cache-Control', 'no-store')
        self.end_headers()
        self.wfile.write(payload)

    def log_message(self, format, *args):
        client = self.headers.get('X-Forwarded-For', self.client_address[0]) if self.headers else self.client_address[0]
        sys.stderr.write(f'{datetime.datetime.now(BAKU):%Y-%m-%d %H:%M:%S} {client} {format % args}\n')

    def send_workbook(self, payload, name):
        """A kept workbook as a download, under the name it was uploaded with."""
        plain = re.sub(r'[^A-Za-z0-9._-]+', '_', name).strip('_') or 'kitab.xlsx'
        self.send_response(200)
        self.send_header('Content-Type', XLSX_TYPE)
        self.send_header('Content-Length', str(len(payload)))
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Content-Disposition', f'attachment; filename="{plain}"; filename*=UTF-8\'\'{urllib.parse.quote(name)}')
        self.end_headers()
        self.wfile.write(payload)

    def do_GET(self):
        if self.path == '/health':
            return self.reply(200, dict(ok=True))
        if self.path == '/history':
            # The list says when and what; the files themselves come only with the Rəhbər's code (POST /history/excel).
            try:
                return self.reply(200, dict(ok=True, workbooks=workbooks()))
            except Exception:
                traceback.print_exc()
                return self.reply(500, dict(error='Tarixçə oxunmadı: server xətası.'))
        served = dict(zip(('/data/real-data.json', '/data/approvals.json'), (DATA_FILE, APPROVALS_FILE))).get(self.path)
        if served and os.path.exists(served):
            # For development (IMPORT_DEV=1 in vite.config.ts); on the server nginx serves the files itself.
            with open(served, 'rb') as current:
                payload = current.read()
            self.send_response(200)
            self.send_header('Content-Type', 'application/json; charset=utf-8')
            self.send_header('Content-Length', str(len(payload)))
            self.send_header('Cache-Control', 'no-store')
            self.end_headers()
            return self.wfile.write(payload)
        self.reply(404, dict(error='Tapılmadı.'))

    def do_POST(self):
        url = urllib.parse.urlsplit(self.path)
        mode = urllib.parse.parse_qs(url.query).get('mode', ['apply'])[0]
        if url.path not in ('/import', '/undo', '/catalog', '/approve', '/history/excel', '/history/restore') or mode not in ('check', 'apply'):
            return self.reply(404, dict(error='Tapılmadı.'))
        length = int(self.headers.get('Content-Length') or 0)
        if length > MAX_BYTES:
            self.close_connection = True
            return self.reply(413, dict(error='Fayl çox böyükdür: 25 MB-dan çox ola bilməz.'))
        # The whole upload is read before any answer: an early reply would leave it unread and break the connection.
        body = self.rfile.read(length) if length > 0 else b''

        if KEY:
            now = time.monotonic()
            failures[:] = [t for t in failures if now - t < 600]
            if len(failures) >= 30:
                return self.reply(429, dict(error='Çox səhv parol cəhdi oldu. 10 dəqiqə sonra yenidən yoxlayın.'))
            if not hmac.compare_digest(self.headers.get('X-Import-Key', '').encode(), KEY):
                failures.append(now)
                time.sleep(1)
                return self.reply(401, dict(error='İmport parolu səhvdir.'))

        with lock:
            try:
                if url.path == '/import':
                    return self.import_workbook(body, mode)
                if url.path == '/catalog':
                    return self.catalog(body, mode)
                if url.path == '/approve':
                    return self.approve(body, mode)
                if url.path == '/history/excel':
                    return self.history_excel(body)
                if url.path == '/history/restore':
                    return self.history_restore(body, mode)
                return self.undo(mode)
            except Exception:
                traceback.print_exc()
                return self.reply(500, dict(error='Gözlənilməz server xətası. Rəqəmlər dəyişmədi.'))

    def stale(self, base):
        """An apply for figures other than those its check saw: someone changed them in between."""
        if self.headers.get('X-Base') == base:
            return False
        self.reply(409, dict(error='Rəqəmlər yoxlamadan sonra dəyişib. Yenidən yoxlayın. Rəqəmlər dəyişmədi.'))
        return True

    def refused_code(self, code, closed='bu addım bağlıdır'):
        """Replies and says so unless the Rəhbər's code is right; a guesser is slowed down, and stopped for a while."""
        if not REHBER_CODE:
            self.reply(403, dict(error=f'Rəhbər kodu serverdə təyin edilməyib: {closed}.'))
            return True
        now = time.monotonic()
        code_failures[:] = [t for t in code_failures if now - t < 600]
        if len(code_failures) >= 10:
            self.reply(429, dict(error='Çox səhv kod cəhdi oldu. 10 dəqiqə sonra yenidən yoxlayın.'))
            return True
        if not hmac.compare_digest(str(code or '').strip().encode(), REHBER_CODE):
            code_failures.append(now)
            time.sleep(1)
            self.reply(401, dict(error='Rəhbər kodu səhvdir.'))
            return True
        return False

    def import_workbook(self, workbook, mode):
        if not workbook:
            return self.reply(400, dict(error='Fayl boşdur.'))
        name = urllib.parse.unquote(self.headers.get('X-File-Name', '') or 'kitab.xlsx')[:200]
        if not workbook.startswith(b'PK'):
            return self.reply(400, dict(error='Bu, .xlsx faylı deyil. Excel-də «.xlsx» kimi saxlayıb yenidən yükləyin.'))
        return self.take_in(workbook, name, mode)

    def take_in(self, workbook, name, mode, kept=None):
        """A workbook's figures in place of the site's: checked first, then applied. A new upload is kept for good;
        a kept one brought back (`kept`, its id) is not kept twice."""
        try:
            data, report = convert(workbook, name)
        except WorkbookError as error:
            self.log_message('refused %s: %s', name, error.message)
            return self.reply(400, dict(error=error.message, details=error.details))

        raw = current_bytes()
        base = fingerprint(raw)
        current = json.loads(raw) if raw else {}
        moved = changes(current, data)
        # Edits made on the site since the last import: a new workbook replaces them with its own figures.
        lost = len(current.get('meta', {}).get('edits', []))
        if mode == 'check':
            return self.reply(200, dict(ok=True, mode='check', base=base, report=report, changes=moved, editsLost=lost))
        if self.stale(base):
            return

        imported = datetime.datetime.now(BAKU)
        data['meta']['importedAt'] = imported.isoformat(timespec='minutes')
        if kept:
            data['meta']['restoredFrom'] = kept
        stamp = new_stamp(imported)
        written = []
        try:
            if raw:
                written.append(keep(f'{stamp}{BEFORE}', raw))  # the current figures are kept before anything changes
            if not kept:
                entry = f'{stamp}-{re.sub(r"[^A-Za-z0-9._-]+", "_", name)[-120:] or "kitab.xlsx"}'
                written.append(keep(entry, workbook))
                written.append(keep(entry + WORKBOOK_META, json.dumps(dict(
                    file=name, importedAt=data['meta']['importedAt'], lines=report['lines'], years=data['meta'].get('years'),
                    sha256=data['meta'].get('sha256')), ensure_ascii=False).encode()))
            write_figures(json.dumps(data, ensure_ascii=False, separators=(',', ':')).encode())
        except OSError:
            traceback.print_exc()
            # No import happened: nothing for an undo to go back to, and no workbook in the list of uploads.
            for path in written:
                if os.path.exists(path):
                    os.remove(path)
            return self.reply(500, dict(error='Fayl yazılmadı: server xətası. Rəqəmlər dəyişmədi.'))
        prune()
        self.log_message('%s %s: %d lines', 'restored' if kept else 'imported', name, report['lines'])
        self.reply(200, dict(ok=True, mode='apply', importedAt=data['meta']['importedAt'], report=report, changes=moved))

    def kept_request(self, body):
        """A request about a kept workbook: its id and the Rəhbər's code. Replies and gives None unless both hold."""
        try:
            request = json.loads(body or b'{}')
        except ValueError:
            self.reply(400, dict(error='Sorğu oxunmadı.'))
            return None
        if not isinstance(request, dict):
            self.reply(400, dict(error='Sorğu oxunmadı.'))
            return None
        if self.refused_code(request.get('code')):
            return None
        path = workbook_path(request.get('id'))
        if path is None:
            self.reply(404, dict(error='Bu fayl serverdə tapılmadı.'))
            return None
        return request['id'], path

    def history_excel(self, body):
        """A kept workbook as it was uploaded — with the Rəhbər's code: it carries what the site never shows."""
        found = self.kept_request(body)
        if not found:
            return
        entry, path = found
        with open(path, 'rb') as workbook:
            payload = workbook.read()
        name = workbook_note(entry).get('file') or entry[STAMP.match(entry).end():]
        self.log_message('downloaded %s', entry)
        self.send_workbook(payload, name)

    def history_restore(self, body, mode):
        """The site's figures back to a kept workbook's — checked and applied as an upload is, and undone the same way."""
        found = self.kept_request(body)
        if not found:
            return
        entry, path = found
        with open(path, 'rb') as workbook:
            payload = workbook.read()
        name = workbook_note(entry).get('file') or entry[STAMP.match(entry).end():]
        return self.take_in(payload, name, mode, kept=entry)

    def catalog(self, body, mode):
        try:
            edit = json.loads(body or b'{}')
        except ValueError:
            return self.reply(400, dict(error='Sorğu oxunmadı.'))
        raw = current_bytes()
        if not raw:
            return self.reply(400, dict(error='Hələ rəqəm yoxdur: əvvəl Excel faylını yükləyin.'))
        base = fingerprint(raw)
        current = json.loads(raw)
        try:
            data, summary = apply_edit(current, edit)
        except EditError as error:
            return self.reply(400, dict(error=error.message))
        moved = changes(current, data)
        if mode == 'check':
            return self.reply(200, dict(ok=True, mode='check', base=base, summary=summary, changes=moved))
        if self.stale(base):
            return

        now = datetime.datetime.now(BAKU)
        data['meta'].setdefault('edits', []).append(dict(at=now.isoformat(timespec='minutes'), op=edit.get('op'), text=summary[0]))
        stamp = new_stamp(now)
        before = None
        try:
            before = keep(f'{stamp}{BEFORE}', raw)  # the current figures are kept before anything changes
            keep(f'{stamp}-deyisiklik.json', json.dumps(edit, ensure_ascii=False).encode())
            write_figures(json.dumps(data, ensure_ascii=False, separators=(',', ':')).encode())
        except OSError:
            traceback.print_exc()
            if before and os.path.exists(before):
                os.remove(before)
            return self.reply(500, dict(error='Dəyişiklik yazılmadı: server xətası. Rəqəmlər dəyişmədi.'))
        prune()
        self.log_message('edit %s: %s', edit.get('op'), summary[0])
        self.reply(200, dict(ok=True, mode='apply', summary=summary, changes=moved))

    def approve(self, body, mode):
        """The Rəhbər's approval of a month's monthly orders, or its withdrawal: one decision for the month, with the
        Rəhbər's code; the amount and lines it covers are kept, so a later change of the figures shows."""
        try:
            request = json.loads(body or b'{}')
            month = int(request.get('month'))
            # A page from before years came in sends no year: its months were all 2026's.
            year = int(request.get('year', LEGACY_YEAR))
        except (ValueError, TypeError):
            return self.reply(400, dict(error='Ay seçilməyib.'))
        action = request.get('action', 'approve')
        if not 1 <= month <= 12 or not 2000 <= year <= 2100 or action not in ('approve', 'revoke'):
            return self.reply(400, dict(error='Sorğu oxunmadı.'))
        if self.refused_code(request.get('code', ''), closed='təsdiq bağlıdır'):
            return

        raw = current_bytes()
        data = json.loads(raw) if raw else {}
        monthly = [line for line in data.get('lines', [])
                   if line.get('year', LEGACY_YEAR) == year and line['month'] == month and line['type'] == 'monthly']
        amount = round(sum(line['amount'] for line in monthly), 2)
        objects = len({line['siteId'] for line in monthly})
        approvals = read_approvals()
        key = approval_key(year, month)
        before = approvals['months'].get(key)
        approved = bool(before) and before.get('state', 'approved') == 'approved'
        name = f'{MONTH_NAMES[month - 1]} {year}'
        summary = dict(year=year, month=month, monthName=name, amount=amount, lines=len(monthly), objects=objects,
                       current=before if approved else None)
        if action == 'approve' and not monthly:
            return self.reply(400, dict(error=f'{name}: aylıq sifariş yoxdur, təsdiqləməyə bir şey yoxdur.'))
        if action == 'revoke' and not approved:
            return self.reply(400, dict(error=f'{name} təsdiqlənməyib: geri alınacaq təsdiq yoxdur.'))
        if mode == 'check':
            return self.reply(200, dict(ok=True, mode='check', **summary))
        expected = request.get('expected')
        if action == 'approve' and (not isinstance(expected, (int, float)) or abs(expected - amount) >= 0.005):
            # The Rəhbər approves the amount they saw: if the figures moved since, they see the new ones first.
            return self.reply(409, dict(error='Rəqəmlər dəyişib. Səhifəni yeniləyib yenidən baxın. Heç nə təsdiqlənmədi.', **summary))

        at = datetime.datetime.now(BAKU).isoformat(timespec='minutes')
        if action == 'approve':
            approvals['months'][key] = dict(state='approved', at=at, by=REHBER_NAME, amount=amount, lines=len(monthly))
        else:
            # Kept, not dropped: a month with no record is as the program left it, and the program approved every month
            # up to September 2026, so a dropped record would quietly turn a withdrawal back into an approval.
            approvals['months'][key] = dict(state='pending', at=at, by=REHBER_NAME)
        approvals['events'].append(dict(year=year, month=month, action=action, at=at, by=REHBER_NAME, amount=amount,
                                        lines=len(monthly)))
        payload = json.dumps(approvals, ensure_ascii=False, indent=1).encode()
        temporary = APPROVALS_FILE + '.tmp'
        try:
            if os.path.exists(APPROVALS_FILE):
                with open(APPROVALS_FILE, 'rb') as current:
                    # Named so an undo of the figures never takes it for them (it ends in «-tesdiq.json», not «-oncesi.json»).
                    keep(f'{new_stamp(datetime.datetime.now(BAKU))}-tesdiq.json', current.read())
            with open(temporary, 'wb') as out:
                out.write(payload)
            replace(temporary, APPROVALS_FILE)
        except OSError:
            traceback.print_exc()
            if os.path.exists(temporary):
                os.remove(temporary)
            return self.reply(500, dict(error='Təsdiq yazılmadı: server xətası. Heç nə dəyişmədi.'))
        self.log_message('%s %s: %s, %.2f', action, name, REHBER_NAME, amount)
        self.reply(200, dict(ok=True, mode='apply', action=action, at=at, by=REHBER_NAME, **summary))

    def undo(self, mode):
        target = undo_target()
        if target is None:
            return self.reply(400, dict(error='Geri qaytarılacaq əvvəlki versiya yoxdur.'))
        raw = current_bytes()
        base = fingerprint(raw)
        current = json.loads(raw) if raw else {}
        with open(target, 'rb') as previous:
            restored_raw = previous.read()
        restored = json.loads(restored_raw)
        result = dict(current=version(current), restore=version(restored), changes=changes(current, restored))
        if mode == 'check':
            return self.reply(200, dict(ok=True, mode='check', base=base, **result))
        if self.stale(base):
            return

        stamp = new_stamp(datetime.datetime.now(BAKU))
        try:
            if raw:
                keep(f'{stamp}-geri-alinan.json', raw)  # the figures taken back are kept all the same
            write_figures(restored_raw)
        except OSError:
            traceback.print_exc()
            return self.reply(500, dict(error='Geri qaytarılmadı: server xətası. Rəqəmlər dəyişmədi.'))
        try:
            os.replace(target, target + '.geri')  # the next undo goes one step further back
        except OSError:
            traceback.print_exc()  # the figures are restored; the next undo would offer this same step, with no change
        prune()
        self.log_message('undid the last change, restored %s (%s edits)', result['restore']['source'], result['restore']['edits'])
        self.reply(200, dict(ok=True, mode='apply', **result))


if __name__ == '__main__':
    os.makedirs(DATA_DIR, exist_ok=True)
    print(f'executive-import on :{PORT}, data {DATA_FILE}', flush=True)
    http.server.ThreadingHTTPServer(('0.0.0.0', PORT), Handler).serve_forever()
