"""JSON-lines service for the native app. No listening sockets."""
import json, os, sys, time, traceback, zipfile
from pathlib import Path
os.umask(0o077)
from private_storage import DATA_ROOT
from server import engine, Handler, TOKEN
from engine import ROOT, dumps
engine.start()
from development import DevelopmentRefresh
development_refresh=DevelopmentRefresh(ROOT,DATA_ROOT)
from update_guard import UpdateGuard
update_guard=UpdateGuard()

def dispatch(path,body):
    body=body or {}
    update_guard.check(path)
    if path=='updates/cancel':return update_guard.cancel()
    if path in ('updates/status','updates/prepare'):
        return update_guard.status(engine,prepare=path=='updates/prepare')
    if path=='development/status':return development_refresh.status(engine)
    if path=='development/apply':return development_refresh.apply(engine,body.get('revision'))
    if path.startswith('personal/'):
        with engine.lock:return engine.personal.request(path.split('/')[-1],body,engine)
    if path.startswith('account/'):
        from accounts import account
        return account(path.split('/')[-1],body)
    if path=='enrollment':
        from enrollment import enrollment
        return enrollment(body if body else None)
    if path in ('optics/monitor','optics/spectrum','optics/display'):
        return engine.optical_preview(path,body)
    if path=='physiology/display':
        from athena import physiology
        now = time.time()
        with engine.lock:
            stream = engine.athena if engine.source=='live' else None
            rows = list(stream.optics) if stream else []
            moving = bool(stream and now-stream.last_motion < 3)
        metrics = physiology(rows,now,moving,preferred=body.get('preferred'),include_trace=False,estimate_breaths=False)
        metrics['time'] = rows[-1][0] if rows else None
        return metrics
    if path=='bluetooth_native':
        with engine.lock:
            if body.get('type')=='athena':
                if engine.source=='live' and engine.live_status.get('athena'):
                    if engine.athena is None:
                        from athena import AthenaStream
                        engine.athena=AthenaStream()
                    engine.athena.feed(engine,body)
            elif body.get('type')=='battery': engine.ingest_battery(body)
            elif body.get('type')=='motion': engine.ingest_motion(body)
            elif body.get('type')=='status':
                engine.live_status=body
                engine.athena=None
                if body.get('state') not in ('connected','streaming'):engine.battery=None
                if engine.source=='live':
                    if body.get('state')=='connecting':
                        for rows in engine.motion_samples.values(): rows.clear()
                        from engine import PacketAssembler
                        from analysis import Filters
                        engine.typing.signal_interrupted('Headset reconnecting')
                        if engine.personal.current:engine.personal.finish('Headset reconnected')
                        if engine.session and engine.session['running']: engine.stop('headset reconnected')
                        engine.assembler=PacketAssembler(engine.ingest); engine.filters=Filters(); engine.notch=Filters(notch_only=True)
                        engine.times.clear(); engine.raw.clear(); engine.filtered.clear(); engine.spectral.clear()
                        engine.spectrum_regions.clear(); engine._spectrum_cache=None
                        engine.artifact_regions.clear(); engine.open_artifact_regions.clear(); engine.artifact_region_time=None
                        engine.quality=[]; engine.band=None
                    engine.status=body
            elif body.get('type')=='packet' and engine.source=='live': engine.assembler.add(body)
        return {}
    if path.startswith('typing/'):return engine.typing_request(path,body)
    if path in ('developer/history','developer/explore'):
        from artifact_explorer import artifact_history
        from artifact_results import artifact_result
        return artifact_history(engine.developer.root) if path.endswith('history') else artifact_result(engine.developer.root,body)
    if path=='developer/annotation-model':
        from artifact_personalization import request as annotation_request
        return annotation_request(engine,body)
    if path=='developer/live':
        with engine.lock:return engine.developer.live_results(body.get('id'),body.get('selection'),notch=body.get('notch') is not False)
    if path=='developer/start':
        with engine.lock:
            if engine.personal.current:raise ValueError('Finish the personal activity first.')
            if engine.typing.running:raise ValueError('Stop typing recording first.')
            if not engine.times or time.time()-engine.times[-1]>1: raise ValueError('Connect a live headset first.')
            from artifact_personalization import select_participant
            return engine.developer.start(body.get('action'),engine.source,bool(engine.session and engine.session['running']),metadata=body.get('participant'),guided=body.get('presentation') if body.get('presentation') in ('identification-v6','identification-v5','identification-v4','grouped-v3') else body.get('presentation')=='guided-v2',reading_seconds=body.get('reading_seconds',0),annotation_profile=select_participant(engine,body.get('participant')),athena=engine.athena is not None)
    if path=='developer/cue':
        with engine.lock: return engine.developer.cue(body)
    if path=='developer/stop':
        with engine.lock: return engine.developer.finish(cancel=(body or {}).get('cancel',engine.developer.current is not None and engine.developer.current['action']!='free_recording'))
    if path=='clock': return {'time':time.time()}
    if path=='bootstrap': return {'token':TOKEN,**engine.catalog()}
    if path=='state': return engine.snapshot(body.get('preview'))
    if path=='source': engine.switch_source(body['source']); return {'ok':True}
    if path=='speller':
        from speller import request
        return request(engine,body)
    if path=='start': return engine.begin(body)
    if path=='event': return engine.event(body)
    if path=='stop': return engine.stop(body.get('reason','stopped'))
    if path=='custom/import':
        from custom_experiments import import_media
        if engine.session and engine.session.get('running'):raise ValueError('Stop recording before importing media')
        return import_media(body)
    if path=='import': return Handler.import_image(None,body)
    if path=='sessions':
        from session_store import saved_sessions
        return saved_sessions(DATA_ROOT)
    if path=='sessions/delete':
        from session_store import delete_session
        return delete_session(engine,body,DATA_ROOT)
    if path.startswith('ersp/'):
        from ersp import request_ersp
        return request_ersp(engine,path)
    if path.startswith('point-statistics/'):
        from point_statistics import request_point_statistics
        return request_point_statistics(engine,path)
    if path.startswith('tf-band/'):
        parts=path.split('/');return engine.result_band(parts[1],parts[2],parts[3])
    if path.startswith('results/'):
        parts=path.split('/')
        if len(parts) in (4,5):return engine.result_window(parts[1],parts[2],parts[3],parts[4] if len(parts)==5 else None)
        view=engine.saved_view(parts[1])
        return {'session':view.session,'analysis':view.analysis()}
    if path.startswith('export/'):
        parts=path.split('/'); kind=parts[1]
        if kind not in ['raw','processed','pdf']: raise ValueError('Unknown export')
        view=engine.saved_view(parts[2]) if len(parts)>2 else engine
        data,mime,name=view.export(kind); directory=DATA_ROOT/'exports'; directory.mkdir(exist_ok=True)
        dest=directory/name; dest.write_bytes(data)
        return {'message':'Saved to '+str(dest),'file':str(dest)}
    if path.startswith('archive/'):
        ident=path.split('/')[-1]
        if not ident or any(c not in '0123456789-abcdef' for c in ident): raise ValueError('Invalid session')
        directory=DATA_ROOT/ident
        if not directory.is_dir(): raise ValueError('Session not found')
        exports=DATA_ROOT/'exports'; exports.mkdir(exist_ok=True); dest=exports/(ident+'.zip')
        with zipfile.ZipFile(dest,'w',zipfile.ZIP_DEFLATED) as z:
            for p in directory.iterdir():
                if p.is_file(): z.write(p,p.name)
        return {'message':'Saved to '+str(dest),'file':str(dest)}
    raise ValueError('Unknown request')

# A separate process owns saved artifact FFT/ERSP work. Its replies may arrive out
# of order; the existing request IDs route them to the matching UI promises.
from artifact_worker import ArtifactWorker
import threading
artifact_worker=ArtifactWorker()
reply_lock=threading.Lock()
def send_reply(line):
    with reply_lock:print(line,flush=True)
def artifact_finished(future,request_id):
    try:send_reply(future.result())
    except Exception as exc:send_reply(dumps({'id':request_id,'error':str(exc)}))

# Consented ERP uploads retry in the background; failures never affect recording.
try:
    from accounts import start_outbox; start_outbox()
except ValueError as e: print('ERP sharing uploader not started:',e,file=sys.stderr,flush=True)
try:
    for line in sys.stdin:
        try:
            request=json.loads(line)
            saved_path=request['path'].split('?')[0].split('/')
            saved_request=request['path'].startswith(('results/','ersp/')) and len(saved_path)>1 and (not engine.session or saved_path[1]!=engine.session.get('id'))
            speller_review=request['path']=='speller' and (request.get('body') or {}).get('action') in ('review-trial','timewise')
            schedule_test=request['path'].startswith('point-statistics/') and 'test=schedule' in request['path']
            if request['path'] in ('developer/explore','developer/personalize') or saved_request or speller_review or schedule_test:
                if request['path']=='developer/personalize' and (engine.developer.current or engine.typing.running or engine.personal.current or engine.session and engine.session.get('running')):raise ValueError('Finish recording before evaluating personalization.')
                update_guard.check(request['path'])
                future=artifact_worker.submit({'id':request['id'],'path':request['path'],'root':str(engine.developer.root),'body':request.get('body') or {}})
                future.add_done_callback(lambda job,ident=request['id']:artifact_finished(job,ident))
                continue
            result=dispatch(request['path'],request.get('body'))
            if request['id'] >= 0: send_reply(dumps({'id':request['id'],'result':result}))
            if development_refresh.restart:
                os.execve(sys.executable,[sys.executable,str(Path(__file__).resolve())],os.environ.copy())
        except Exception as e:
            traceback.print_exc(file=sys.stderr)
            send_reply(dumps({'id':request.get('id'),'error':str(e)}))
finally:
    artifact_worker.close()
    engine.typing.stop('Desktop closed')
    engine.developer.finish(cancel=True)
    engine.stop('desktop closed')
    if engine.bridge: engine.bridge.terminate()
