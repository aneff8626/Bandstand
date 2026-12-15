"""Static saved-writing summaries, without reading another activity's state."""
import json,re
from pathlib import Path
from functools import lru_cache

@lru_cache(maxsize=64)
def _metrics(path,stamp):
    words=usable=0
    with Path(path).open() as handle:
        for line in handle:
            try:r=json.loads(line)
            except ValueError:continue
            words+=1;usable+=bool(r.get('accepted',{}).get('context'))
    return dict(words=words,usable_words=usable)

def saved_writing(root,identifier,participant=False):
    if not isinstance(identifier,str) or not re.fullmatch(r'[A-Za-z0-9_-]{1,80}',identifier):raise ValueError('Invalid writing session')
    root=Path(root);directory=root/identifier
    if directory.is_symlink():raise ValueError('Invalid writing session')
    path=directory/'session.json'
    if not path.is_file():raise ValueError('Writing session not found')
    session=json.loads(path.read_text())
    if participant:return participant_writing(root,identifier)
    trials=directory/'trials.jsonl'
    metrics=_metrics(str(trials),(trials.stat().st_mtime_ns,trials.stat().st_size)) if trials.is_file() else dict(words=0,usable_words=0)
    # Retain the report actually available at the end of this session. Never
    # relabel today's cumulative test as a past session's forward accuracy.
    report=session.get('decoder_report');history=root/'evaluation_history.jsonl'
    if report is None and history.is_file():
        with history.open() as handle:
            for line in handle:
                try:r=json.loads(line)
                except ValueError:continue
                if r.get('evaluated_at',0)<=session.get('ended',0):report=r.get('report')
    return dict(session={k:session.get(k) for k in ('id','started','ended','capture','source','stop_reason')},history=metrics,decoder=report,scope='Cumulative decoder test available when this recording ended; not a test of this session alone.')


def participant_writing(root,identifier):
    """Aggregate one exact local participant identity; never infer identity from text."""
    subjects={}
    for path in (root.parent/'participant-context').glob('*.json'):
        record=json.loads(path.read_text())
        if record.get('session_id'):
            subjects[record['session_id']]=str(record.get('fields',{}).get('subject') or '').strip()
    sessions=[]
    for path in root.glob('*/session.json'):
        if path.parent.is_symlink():continue
        record=json.loads(path.read_text())
        if not record.get('ended') or record.get('synthetic') or re.search('simulation|synthetic|example|demo',record.get('source') or '',re.I):continue
        record['_subject']=subjects.get(record.get('id'),str(record.get('subject_id') or '').strip())
        sessions.append(record)
    seed=next((r for r in sessions if r.get('id')==identifier),None)
    if seed is None:raise ValueError('Saved participant recording not found')
    selected=sorted((r for r in sessions if r['_subject']==seed['_subject']),key=lambda r:r.get('started',0))
    totals=dict(words=0,usable_words=0,duration_seconds=0,sessions=len(selected))
    for record in selected:
        path=root/record['id']/'trials.jsonl'
        if path.is_file():
            counts=_metrics(str(path),(path.stat().st_mtime_ns,path.stat().st_size))
            for key,value in counts.items():totals[key]+=value
        totals['duration_seconds']+=max(0,record['ended']-record['started'])
    result=saved_writing(root,selected[-1]['id'])
    result['history']=totals;result['participant']=seed['_subject']
    result['scope']='Latest saved cumulative decoder test for these recordings.'
    # Current decoder reports are corpus-wide, without participant-scoped fits.
    # A mixed corpus cannot be presented as this participant's accuracy.
    if len({r['_subject'] for r in sessions})>1:
        result['decoder']=None
        result['unavailable_reason']='No participant-specific prediction test is saved yet.'
    return result
