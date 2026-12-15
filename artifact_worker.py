"""Saved artifact analysis in one low-priority, single-threaded subprocess.

Native input dispatch never waits for this worker: packets, cue acknowledgments,
clock requests and Stop stay on the main service. At most two jobs can be queued.
"""
import atexit, json, os, subprocess, sys, threading, time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

class ArtifactWorker:
    def __init__(self):
        self.pool=ThreadPoolExecutor(max_workers=1,thread_name_prefix='artifact-results')
        self.slots=threading.BoundedSemaphore(2)
        self.process=None;self.lock=threading.Lock();self.closed=False
        atexit.register(self.close)
    def _run(self,request):
        start=time.monotonic()
        with self.lock:
            if self.closed:raise RuntimeError('Artifact analysis worker is closed')
            if self.process is None or self.process.poll() is not None:
                env={**os.environ,'PYTHONDONTWRITEBYTECODE':'1','OPENBLAS_NUM_THREADS':'1','OMP_NUM_THREADS':'1','MKL_NUM_THREADS':'1','VECLIB_MAXIMUM_THREADS':'1'}
                self.process=subprocess.Popen([sys.executable,'-B',str(Path(__file__).resolve()),'--worker'],stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True,bufsize=1,env=env)
            process=self.process
        process.stdin.write(json.dumps(request)+'\n');process.stdin.flush()
        reply=process.stdout.readline()
        if not reply:raise RuntimeError('Artifact analysis worker stopped; reopen the result to retry.')
        duration=time.monotonic()-start
        if duration>.5:print(f'Artifact analysis stage={request.get("path",request["body"].get("stage","full"))} seconds={duration:.3f} reply_bytes={len(reply)}',file=sys.stderr,flush=True)
        return reply.rstrip('\n')
    def submit(self,request):
        if not self.slots.acquire(blocking=False):raise ValueError('An analysis is already queued; wait for it to finish, then retry.')
        try:future=self.pool.submit(self._run,request)
        except BaseException:self.slots.release();raise
        future.add_done_callback(lambda _:self.slots.release())
        return future
    def close(self):
        with self.lock:
            self.closed=True
            if self.process is not None and self.process.poll() is None:self.process.terminate()
        self.pool.shutdown(wait=False,cancel_futures=True)


def worker_main():
    try:os.nice(5)
    except (AttributeError,OSError):pass
    from artifact_results import artifact_result
    from engine import dumps, Engine
    viewer=object.__new__(Engine);viewer.lock=threading.RLock();viewer.session=None
    for line in sys.stdin:
        request={}
        try:
            request=json.loads(line);body=request['body']
            path=request.get('path','developer/explore')
            if path=='developer/explore':result=artifact_result(request['root'],body)
            elif path=='developer/personalize':
                from artifact_personalization import evaluate
                result=evaluate(Path(request['root']).parent,body.get('id'))
            elif path.startswith('results/'):
                parts=path.split('/')
                if len(parts) in (4,5):result=viewer.result_window(parts[1],parts[2],parts[3],parts[4] if len(parts)==5 else None)
                else:
                    view=viewer.saved_view(parts[1]);result={'session':view.session,'analysis':view.analysis()}
            elif path.startswith('point-statistics/'):
                from point_statistics import request_point_statistics
                result=request_point_statistics(viewer,path)
            elif path.startswith('ersp/'):
                from ersp import request_ersp
                result=request_ersp(viewer,path)
            elif path=='speller' and body.get('action') in ('review-trial','timewise'):
                from speller import request as speller_request
                result=speller_request(viewer,body)
            else:raise ValueError('Unknown saved-results request')
            print(dumps({'id':request['id'],'result':result}),flush=True)
        except Exception as exc:
            print(json.dumps({'id':request.get('id'),'error':str(exc)}),flush=True)

if __name__=='__main__':worker_main()
