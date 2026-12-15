"""Process-local scratch space for generated EEG; never the participant archive."""
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Lock

_stores={}
_lock=Lock()

def preview_root(archive,create=True):
    key=str(Path(archive).resolve())
    with _lock:
        if key not in _stores:
            if not create:return None
            _stores[key]=TemporaryDirectory(prefix='bandstand-preview-')
        return Path(_stores[key].name)

def recording_directory(archive,session,archived=False):
    root=preview_root(archive) if session.get('source')=='simulation' and not archived else Path(archive)
    return root/session['id']
