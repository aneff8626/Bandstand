"""Writing Decoder local fusion. The same scoring function serves live and replay."""
import json
import numpy as np
from semantic_decoder import unit,apply,four_choice_scores
from writing_sensors import SIZES,valid_groups


def combine(eeg, history, sensors, models):
    """Equal source weights, not confidence estimates. Correlated optical views
    share one vote. Absent groups don't contribute a predicted vector."""
    into = {}
    for name, values in valid_groups(sensors).items():
        if name not in models:
            continue
        fit = models[name]
        x = np.asarray(values)
        if np.mean(np.abs((x-fit[0])/fit[1])>6)>.25:
            continue
        into[name] = apply(fit,x[None])[0]
    votes = [eeg]
    for group in (('pulse',), ('motion',), ('density','tissue','cortical','activation')):
        selected = [into[k] for k in group if k in into]
        if selected:
            votes.append(unit(np.mean(selected,axis=0)))
    headset = unit(np.mean(votes,axis=0))
    return (headset, unit(eeg+history) if history is not None else eeg,
            unit(headset+history) if history is not None else headset, list(into))


def sensor_models(db, where='1'):
    # Each source is trained only on examples which actually measured it.
    # Models use the same bounded two-pass ridge fitting as the EEG path.
    from cumulative_semantic import cumulative_ridge
    models, counts = {}, {}
    for name in SIZES:
        query = f"({where}) AND id IN (SELECT id FROM writing_inputs WHERE kind='{name}')"
        count = db.execute('SELECT count(*) FROM examples WHERE '+query).fetchone()[0]
        counts[name] = count
        if count >= 16:
            feature = f"(SELECT value FROM writing_inputs w WHERE w.id=examples.id AND w.kind='{name}')"
            models[name],_ = cumulative_ridge(db,query,feature=feature)
    return models, counts


def forward(db,root):
    """Entire later days for testing. No choice of weights from test scores.
    Exclude post-onset legacy modes and purge the history before the cutoff."""
    from cumulative_semantic import cumulative_ridge, array, batches
    db.execute('DROP TABLE IF EXISTS temp.causal_sessions')
    db.execute('CREATE TEMP TABLE causal_sessions(session TEXT PRIMARY KEY,day TEXT)')
    for session,first in db.execute('SELECT session,min(onset) FROM examples GROUP BY session'):
        file = root/session/'session.json'
        try:
            meta = json.loads(file.read_text()) if file.is_file() else {}
        except (ValueError,OSError):
            continue
        if meta.get('prediction_delay') or meta.get('source','live')!='live':
            continue
        day = db.execute("SELECT date(?,'unixepoch','localtime')",(first,)).fetchone()[0]
        db.execute('INSERT INTO causal_sessions VALUES(?,?)',(session,day))
    eligible = 'session IN (SELECT session FROM causal_sessions)'
    models,counts = sensor_models(db,eligible)
    report = dict(sensor_training=counts,method='later-days-v1')
    days = [d for d, in db.execute('SELECT DISTINCT day FROM causal_sessions ORDER BY day')]
    if len(days)<2:
        return report,models,eligible
    boundary = days[max(1,int(.7*len(days)))]
    db.execute('DROP TABLE IF EXISTS temp.earlier')
    db.execute('CREATE TEMP TABLE earlier AS SELECT session FROM causal_sessions WHERE day<?',(boundary,))
    test = eligible+' AND session NOT IN (SELECT session FROM earlier)'
    start = db.execute('SELECT min(onset) FROM examples WHERE '+test).fetchone()[0]
    # Select by session start, then remove any trailing support crossing the split.
    train = 'session IN (SELECT session FROM earlier) AND end<'+str(float(start)-61)
    count=db.execute('SELECT count(*) FROM examples WHERE '+train).fetchone()[0]
    if count<16:
        return report,models,eligible
    rows=db.execute(f"""SELECT id,x,y,h,previous,text,session FROM examples e WHERE {test}
        AND NOT EXISTS(SELECT 1 FROM examples WHERE {train} AND lower(text)=lower(e.text))
        ORDER BY onset DESC,id LIMIT 512""").fetchall()
    if len(rows)<16:
        return report,models,eligible
    # Missing previous text falls back to the earlier training mean for that
    # baseline, and to the headset alone for fusion, never to the target.
    train_eeg,_=cumulative_ridge(db,train)
    fitted,earlier_counts=sensor_models(db,train)
    report["earlier_counts"]=earlier_counts
    typical=unit(sum(y.sum(0) for _,y in batches(db,train)))
    target=np.array([array(r[2]) for r in rows])
    texts=[r[5] for r in rows]
    pred=apply(train_eeg,np.array([array(r[1]) for r in rows]))
    previous=[];paired=[];multi=[];complete=[];supported=[];history=[]
    for idx,(ident,_,_,h,prior,_,_) in enumerate(rows):
        values={k:array(v).tolist() for k,v in db.execute('SELECT kind,value FROM writing_inputs WHERE id=?',(ident,))}
        h=unit(array(h)) if prior else None
        if prior:history.append(idx)
        sensor,both,all_data,names=combine(pred[idx],h,values,fitted)
        previous.append(h if prior else typical)
        paired.append(both);multi.append(sensor);complete.append(all_data)
        if names:supported.append(idx)
    def score(ids,aux=False):
        if len(ids)<4:return None
        sources={'text_history':previous,'writing_eeg':paired}
        if aux:sources.update(headset=multi,all_info=complete)
        return four_choice_scores(pred[ids],target[ids],{k:np.asarray(v)[ids] for k,v in sources.items()},
                                  [texts[i] for i in ids])
    result=score(list(range(len(rows))))
    if result:
        report.update(scores=result,train_n=count,test_days=len(days)-days.index(boundary),
                      test_sessions=len({r[6] for r in rows}),with_history=len(history),
                      history_scores=score(history),sensor_test_n=len(supported),
                      sensor_scores=score(supported,True) if len(supported)>=16 else None)
    return report,models,eligible


class PreviousWriting:
    """Only finished phrases in the same writing context. Encoding never blocks BLE."""
    def __init__(self):
        import threading
        self.lock = threading.Lock()
        self.reset()
        self.busy = False
        self.failed = False

    def reset(self):
        with self.lock:
            self.words = []
            self.last = None
            self.current = self.pending = None
            self.generation = object()

    def warm(self):
        # Load the bundled encoder before the first phrase ends. Queue one
        # throwaway input, never publish it or keep it as a writing example.
        import threading
        with self.lock:
            if self.busy:return
            self.pending = (None,0,' ')
            self.busy=True
        threading.Thread(target=self._encode,daemon=True,name='Writing encoder warmup').start()

    def observe(self, word):
        import re, threading
        if not word.get('label') or word.get('unsupported') or word.get('cancelled'):
            self.reset()
            return
        if self.last is not None and word['onset']-self.last > 5:
            self.reset()
        self.last = word['committed']
        self.words.append(word.get('typed') or word['label'])
        if len(self.words)<12 and not re.search(r'[.!?;:]\W*$',self.words[-1]):
            return
        phrase=' '.join(self.words)[:500]
        self.words=[]
        if len(phrase.split())<3:
            return
        with self.lock:
            self.current=None
            self.generation=object()
            self.pending=(self.generation,self.last,phrase)
            if self.busy:return
            self.busy=True
        threading.Thread(target=self._encode,daemon=True,name='Previous phrase').start()

    def _encode(self):
        from semantic_decoder import encode
        import time
        while True:
            with self.lock:
                if self.pending is None:
                    self.busy=False
                    return
                ticket,stamp,phrase=self.pending
                self.pending=None
            try:
                vector=encode([phrase])[0]
                with self.lock:
                    if ticket is self.generation:
                        self.current=(max(stamp,time.time()),vector)
                        self.failed=False
            except Exception:
                self.failed=True

    def before(self,cutoff):
        current=self.current
        if current is not None and current[0]<cutoff and self.last is not None and cutoff-self.last<=5:
            return current[1]
