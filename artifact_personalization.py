"""Local-only artifact candidates. Cue agreement is not verified behavioral accuracy.

All evaluation splits keep a complete repetition's positive and quiet windows
 together. Named participants can accumulate sessions; unnamed recordings cannot.
No candidate is activated by training, importing, or downloading the app.
"""
import hashlib,json,re,os,time
from pathlib import Path
import numpy as np
from analysis import CHANNELS,FS

CONTRACT={'channels':CHANNELS,'sampling_rate':FS,'reference':'Muse native reference','units':'microvolts','window_samples':FS//2}
LABELS={'blink':'Blink','horizontal':'Horizontal saccade','vertical':'Vertical eye movement','jaw':'Jaw clench / facial tension','smile':'Smile / facial tension','speech':'Speech-related artifact','head':'Head movement','tongue':'Tongue movement'}
def family(action):
 if action=='blink':return 'blink'
 if action in ('look_left','look_right'):return 'horizontal'
 if action in ('look_up','look_down'):return 'vertical'
 if action=='jaw_clench':return 'jaw'
 if action.startswith('smile'):return 'smile'
 if action=='talking' or action.startswith('speech_'):return 'speech'
 if action.startswith('head_'):return 'head'
 if action.startswith('tongue_'):return 'tongue'
 return None

def folder(root):
 p=Path(root)/'artifact-personalization'
 if p.is_symlink():raise ValueError('Invalid personalization folder')
 p.mkdir(exist_ok=True,mode=0o700);return p

def write_json(path,value):
 if path.is_symlink():raise ValueError('Invalid model path')
 tmp=path.with_suffix('.tmp');tmp.write_text(json.dumps(value,allow_nan=False));tmp.chmod(0o600);os.replace(tmp,path)

def read_json(path):
 return json.loads(path.read_text()) if path.exists() and not path.is_symlink() else None

def load_active(root):
 """Explicit local activation manifest required, even for a legacy profile."""
 try:
  p=folder(root);s=read_json(p/'active.json')
  if not s or s.get('enabled') is not True:return None
  model=read_json(p/'active-model.json')
  if model is None or hashlib.sha256(json.dumps(model,sort_keys=True).encode()).hexdigest()!=s.get('sha256'):return None
  if model.get('method')=='local-linear-v1' and (model.get('contract')!=CONTRACT or model.get('version',0)<4):return None
  return model
 except (ValueError,OSError,TypeError):return None

def features(x,t):
 x=np.asarray(x,float);t=np.asarray(t,float)
 if x.shape!=(FS//2,4) or t.shape!=(FS//2,) or not np.isfinite(x).all() or not np.isfinite(t).all():return None
 if np.any(np.abs(x)>=995) or np.any(np.std(x,axis=0)<.01) or np.any(np.diff(t)<=0) or np.any(np.diff(t)>1.75/FS):return None
 y=x-np.median(x[:8],axis=0);f=np.fft.rfftfreq(len(x),1/FS);p=np.abs(np.fft.rfft((x-x.mean(0))*np.hanning(len(x))[:,None],axis=0))**2
 hf=p[(f>=25)&(f<=45)].sum(0)/np.maximum(p[(f>=2)&(f<=45)].sum(0),1e-9)
 return np.r_[np.stack([z.mean(0) for z in np.array_split(y,4)]).ravel(),np.log1p(np.ptp(x,axis=0)),np.log1p(x.std(0)),hf]

def fit(X,y):
 X=np.asarray(X);y=np.asarray(y,bool);center=X.mean(0);scale=X.std(0);scale[scale<1e-6]=1;z=(X-center)/scale
 means=np.array([z[y==k].mean(0) for k in (0,1)])
 cov=sum((z[y==k]-means[k]).T@(z[y==k]-means[k])/max(1,sum(y==k)-1) for k in (0,1))/2
 cov=.2*cov+.8*np.diag(np.diag(cov))+np.eye(z.shape[1])*.01
 w=np.linalg.solve(cov,means[1]-means[0]);intercept=-float((means[0]+means[1])@w/2)
 return dict(center=center.tolist(),scale=scale.tolist(),weight=w.tolist(),intercept=intercept)

def score(model,x):return float(((np.asarray(x)-model['center'])/model['scale'])@np.asarray(model['weight'])+model['intercept'])
def metric(actual,predicted):
 a=np.asarray(actual,bool);p=np.asarray(predicted,bool);tp=int(sum(a&p));fn=int(sum(a&~p));tn=int(sum(~a&~p));fp=int(sum(~a&p))
 sen=tp/(tp+fn) if tp+fn else None;spe=tn/(tn+fp) if tn+fp else None
 return dict(tp=tp,fn=fn,tn=tn,fp=fp,sensitivity=sen,specificity=spe,accuracy=(tp+tn)/len(a) if len(a) else None,balanced_accuracy=(sen+spe)/2 if sen is not None and spe is not None else None)

def default_hit(target,events):
 names=' '.join(e['label'].lower() for e in events)
 if target=='blink':return 'probable blink' in names
 if target=='horizontal':return 'horizontal saccade' in names or 'horizontal eye movement' in names
 # Generic blink/vertical unresolved does not correctly name vertical movement.
 if target=='vertical':return 'vertical eye movement' in names
 if target in ('jaw','smile','speech','tongue'):return 'muscle' in names
 return 'head rotation' in names or 'head movement' in names

def ocular_proposals(events):
 return [e for e in events if e.get('kind')=='ocular' or any(word in e.get('label','').lower() for word in ('blink','saccade','eye movement'))]

def supported_prediction(target,model,vector,events):
 # A small personal calibration may refine an independently detected ocular
 # transient; it must not turn ordinary background drift into a new blink.
 if target in ('blink','horizontal','vertical') and not ocular_proposals(events):return False
 if target=='blink' and any(default_hit(axis,events) for axis in EYE_AXES):return False
 return score(model,vector)>0

EYE_AXES=('horizontal','vertical')

def motion_lookup(samples):
 """Replay the live half-second motion veto using only samples already received."""
 sensors={}
 for name in ('acc','gyro'):
  rows=[(v.get('sample_end',v['received'])-(2-i)/52,v['received'],xyz) for v in samples
        if v.get('sensor')==name for i,xyz in enumerate(v.get('values',[]))]
  if rows:
   sensors[name]=(np.array([r[0] for r in rows]),np.array([r[1] for r in rows]),np.array([r[2] for r in rows]))
 def motion(at):
  for name,(timestamps,received,values) in sensors.items():
   v=values[(timestamps>at-.5)&(timestamps<=at)&(received<=at)]
   if len(v)<6:continue
   energy=np.mean(np.sum((v-v.mean(0) if name=='acc' else v)**2,axis=1))
   if energy>(.035 if name=='acc' else 8)**2:return {'moving':True}
  return {'moving':False}
 return motion

def fit_eye_limit(target,observations):
 """Learn an amplitude floor only for morphology-supported events.
 Each trial contributes one maximum, including quiet and off-axis controls.
 A weak calibration cannot remove an existing default detection.
 """
 from live_artifacts import AXIS_FLOORS,AXIS_LIMITS
 def peak(o):return max(w.get('axes',{}).get(target,0.) for w in o['windows'])
 pos=[peak(o) for o in observations if o['actual'] and peak(o)>0]
 neg=[peak(o) for o in observations if not o['actual']]
 if len(pos)<2 or not neg:return AXIS_LIMITS[target]
 limit=max(AXIS_FLOORS[target],.65*float(np.median(pos)),1.1*max(neg))
 return min(AXIS_LIMITS[target],limit)

def eye_prediction(target,o,limit):
 from live_artifacts import axis_hit
 return any(axis_hit(target,w.get('axes',{}).get(target,0.),{target:limit})
            or default_hit(target,[{'label':s} for s in w['default']]) for w in o['windows'])

def extract(path):
 from live_artifacts import detect_events
 r=read_json(path);data=path.with_suffix('.npz')
 if not r or r.get('source')!='live' or data.is_symlink() or not data.exists() or r.get('channels')!=CHANNELS:return [],0
 with np.load(data,allow_pickle=False) as d:t=d['times'];x=d['raw']
 obs={c['index']:c['displayed_at'] for c in r.get('displayed_cues',[]) if isinstance(c.get('displayed_at'),(float,int))};rows=[];excluded=0
 cues=r.get('cues',[])
 motion=motion_lookup(read_json(path.with_suffix('.motion.json')) or [])
 athena=r.get('athena',False)
 clip=724.9 if athena else 995.
 for i,c in enumerate(cues):
  target=family(c.get('action') or r.get('requested_action') or r.get('action',''))
  if not target or not c.get('active') or not c.get('transition',True):continue
  at=obs.get(c['index'])
  if at is None or not np.isfinite(at) or abs(at-c['onset'])>.25:excluded+=1;continue
  # No quiet sample may overlap a previous active/return transition. A .75s
  # guard after return avoids teaching the model that return saccades are quiet.
  previous=[q for j,q in enumerate(cues[:i]) if q.get('transition') or (j>0 and not q.get('active') and cues[j-1].get('active'))]
  last=previous[-1] if previous else None
  quiet_start=at-.6
  if target in EYE_AXES and r.get('presentation')=='grouped-v3':quiet_start=at-1.375
  if last and (last.get('active') or obs.get(last['index'],last['onset'])+.75>quiet_start):excluded+=1;continue
  def window(start):
   a=np.searchsorted(t,start);xx=x[a:a+FS//2];tt=t[a:a+FS//2]
   if not len(tt) or abs(tt[0]-start)>1.75/FS:return None
   f=features(xx,tt)
   if f is None or np.max(np.abs(xx))>=clip:return None
   axes={}
   events=detect_events(xx,tt,{'clip':clip},athena=athena,motion=motion(tt[-1]),proposals=axes)
   return {'features':f.tolist(),'default':[e['label'] for e in events],'axes':axes}
  stop=next((obs.get(q['index'],q['onset']) for q in cues[i+1:] if not q.get('active')),at+1.25)
  # Blink's short visual cue ends before the blink itself; retain its recovery.
  end=at+1.25 if target=='blink' else min(at+1.25,stop)
  if target in EYE_AXES:
   # The timeline is predictable. Include anticipatory movements and
   # compare with equal time during the instructed hold (no transition).
   # Both intervals precede the return cue. No window crosses groups.
   if stop-at<1.875 or stop>t[-1]+2/FS:excluded+=1;continue
   offsets=np.arange(11)/16
   if r.get('presentation')=='grouped-v3':
    # Older, unannounced cues have a longer pre-cue rest.
    positive=[window(at+dt) for dt in offsets]
    quiet=[window(at-1.375+dt) for dt in offsets]
   else:
    positive=[window(at-.375+dt) for dt in offsets]
    quiet=[window(at+.75+dt) for dt in offsets]
   if any(w is None for w in positive+quiet):excluded+=1;continue
  else:
   quiet=[window(quiet_start)]
   positive=[v for offset in np.arange(0,max(0,end-at-.5)+1e-6,.125) if (v:=window(at+offset)) is not None]
   if not positive or quiet[0] is None:excluded+=1;continue
  # One group per repetition, shared across directions. Never split overlapping
  # windows or the paired quiet window between training and testing.
  repetition=c.get('repetition',sum(bool(q.get('active') and q.get('transition',True)) for q in cues[:i])+1)
  rows.append(dict(session=r['id'],group=f"{r['id']}:{repetition}",target=target,positive=positive,quiet=quiet))
 return rows,excluded

def source_digest(path):
 motion=path.with_suffix('.motion.json')
 return hashlib.sha256(path.read_bytes()+path.with_suffix('.npz').read_bytes()+
                       (motion.read_bytes() if motion.exists() else b'')).hexdigest()

def evaluate(root,identifier):
 """Called only in the low-priority worker, never in EEG packet handling."""
 if not isinstance(identifier,str) or not re.fullmatch(r'[A-Za-z0-9-]{1,100}',identifier):raise ValueError('Invalid recording ID')
 root=Path(root);base=root/'developer';record=read_json(base/(identifier+'.json'))
 if not record:raise ValueError('Recording not found')
 subject=(record.get('participant') or {}).get('subject_id','').strip();scope='subject:'+subject if subject else 'session:'+identifier
 paths=[]
 for p in sorted(base.glob('*.json')):
  if p.name.endswith(('.motion.json','.pending.json')):continue
  r=read_json(p)
  if r and (r.get('id')==identifier or subject and (r.get('participant') or {}).get('subject_id','').strip()==subject):paths.append(p)
 # Bound work and keep the newest named sessions. No cross-person fallback.
 paths=paths[-40:];rows=[];excluded=0;provenance=[]
 for p in paths:
  rr,n=extract(p);rows.extend(rr);excluded+=n
  if rr:provenance.append({'id':p.stem,'sha256':source_digest(p)})
 targets=sorted({family(c.get('action') or record.get('requested_action') or record.get('action','')) for c in record.get('cues',[]) if c.get('active')} - {None})
 if subject:targets=sorted({row['target'] for row in rows})
 result={'id':identifier,'scope':scope,'subject_id':subject,'sessions':len(provenance),'excluded':excluded,'basis':'Cue-based estimates; actions and quiet periods are not independently verified.','evaluation':'Leave-one-session-out when each training split has both classes; otherwise leave-one-repetition-out within session. Quiet periods may contain unnoticed artifacts.','comparisons':{},'candidate':None}
 models={};axis_limits={}
 for target in targets:
  observations=[]
  for row in rows:
   observations.extend([dict(session=row['session'],group=row['group'],actual=row['target']==target,windows=row['positive']),dict(session=row['session'],group=row['group'],actual=False,windows=row['quiet'])])
  positive_groups={o['group'] for o in observations if o['actual']};negative_groups={o['group'] for o in observations if not o['actual']}
  if len(positive_groups)<3 or len(negative_groups)<3:
   result['comparisons'][target]={'label':LABELS[target],'available':False,'reason':'Need at least three usable repetitions with quiet comparison windows.'};continue
  sessions=sorted({o['session'] for o in observations})
  splitkey='session' if len(sessions)>1 and all(any(o['actual'] for o in observations if o['session']!=s) and any(not o['actual'] for o in observations if o['session']!=s) for s in sessions) else 'group'
  actual=[];personal=[];default=[]
  for group in sorted({o[splitkey] for o in observations}):
   train=[o for o in observations if o[splitkey]!=group];test=[o for o in observations if o[splitkey]==group]
   if not any(o['actual'] for o in train) or not any(not o['actual'] for o in train):continue
   if target in EYE_AXES:
    limit=fit_eye_limit(target,train)
    for o in test:
     actual.append(o['actual']);personal.append(eye_prediction(target,o,limit))
     default.append(any(default_hit(target,[{'label':s} for s in w['default']]) for w in o['windows']))
    continue
   m=fit([w['features'] for o in train for w in o['windows']],[o['actual'] for o in train for w in o['windows']])
   for o in test:
    actual.append(o['actual']);personal.append(any(supported_prediction(target,m,w['features'],[{'label':s} for s in w['default']]) for w in o['windows']));default.append(any(default_hit(target,[{'label':s} for s in w['default']]) for w in o['windows']))
  old,new=metric(actual,default),metric(actual,personal)
  if new['sensitivity'] is None or new['specificity'] is None:continue
  if target in EYE_AXES:axis_limits[target]=fit_eye_limit(target,observations)
  else:models[target]=fit([w['features'] for o in observations for w in o['windows']],[o['actual'] for o in observations for w in o['windows']])
  result['comparisons'][target]=dict(label=LABELS[target],available=True,default=old,personalized=new,split=splitkey,improved=new['balanced_accuracy']>old['balanced_accuracy'])
 if models or axis_limits:
  model={'method':'local-linear-v1','version':5,'axis_limits':axis_limits,'contract':CONTRACT,'scope':scope,'subject_id':subject,'models':models,'provenance':provenance,'trained_at':max((p.stat().st_mtime for p in paths),default=0)}
  key=hashlib.sha256(json.dumps(model,sort_keys=True).encode()).hexdigest();result['candidate']=key
  write_json(folder(root)/(key+'.json'),{'model':model,'evaluation':result})
 return result

def apply_profile(x,t,profile,default_events):
 if profile.get('method')!='local-linear-v1':
  from calibrated_artifacts import classify
  return classify(x,t,profile)
 if not profile['models']:return default_events
 f=features(x,t)
 if f is None:return default_events
 targets=profile['models'];hits=[key for key,m in targets.items() if supported_prediction(key,m,f,default_events)]
 # Replace only the trained artifact families; preserve all contact/dropout flags.
 def replaced(e):return any(default_hit(key,[e]) for key in targets)
 events=[e for e in default_events if not replaced(e) and not (any(k in ('blink','horizontal','vertical') for k in hits) and e in ocular_proposals(default_events))]
 # Independent detectors may produce competing uncertain labels. Their
 # reported per-label metrics use this same multi-label decision rule.
 for k in hits:
  ocular=k in ('blink','horizontal','vertical');proposals=ocular_proposals(default_events) if ocular else []
  onset=min(e['onset'] for e in proposals) if proposals else float(t[0]);offset=max(e['offset'] for e in proposals) if proposals else float(t[-1])
  events.append(dict(label=LABELS[k],channels=['AF7','AF8'] if ocular else CHANNELS[:],kind='ocular' if ocular else 'noise',onset=onset,offset=offset,uncertain=True,evidence='local personalized model; generic ocular proposal required' if ocular else 'local personalized model'))
 return events

def activate(root,key):
 if not isinstance(key,str) or not re.fullmatch(r'[0-9a-f]{64}',key):raise ValueError('Invalid candidate')
 p=folder(root);candidate=read_json(p/(key+'.json'))
 if not candidate:raise ValueError('Candidate not found')
 model=candidate['model']
 if hashlib.sha256(json.dumps(model,sort_keys=True).encode()).hexdigest()!=key:raise ValueError('Candidate integrity check failed')
 if model.get('contract')!=CONTRACT or model.get('version',0)<4:raise ValueError('This candidate needs reevaluation with current safeguards.')
 for source in model['provenance']:
  if not re.fullmatch(r'[A-Za-z0-9-]{1,100}',source['id']):raise ValueError('Invalid source recording')
  j=Path(root)/'developer'/(source['id']+'.json');n=j.with_suffix('.npz')
  if not j.exists() or not n.exists() or (source_digest(j) if model['version']>=5 else hashlib.sha256(j.read_bytes()+n.read_bytes()).hexdigest())!=source['sha256']:raise ValueError('Source recording changed or was deleted; evaluate again.')
 write_json(p/'active-model.json',model);write_json(p/'active.json',dict(enabled=True,sha256=key,scope=model['scope'],approved_at=time.time()))
 return model

def request(engine,body):
 root=engine.developer.root.parent;action=body.get('action','status')
 with engine.lock:
  if action in ('activate','restore') and (engine.developer.current or engine.typing.running or engine.personal.current or engine.session and engine.session.get('running')):raise ValueError('Finish recording before changing the annotation model.')
  if action=='activate':engine.artifact_profile=activate(root,body.get('candidate'))
  elif action=='restore':write_json(folder(root)/'active.json',{'enabled':False});engine.artifact_profile=None
  elif action!='status':raise ValueError('Unknown personalization action')
  profile=engine.artifact_profile
  return {'active':bool(profile),'scope':profile.get('scope','legacy local calibration') if profile else None}

def select_participant(engine,metadata):
 """A newly supplied participant identity must not inherit another person's model."""
 subject=(metadata or {}).get('subject_id','').strip()
 profile=engine.artifact_profile
 if profile and subject and profile.get('subject_id')!=subject:
  engine.artifact_profile=None
  write_json(folder(engine.developer.root.parent)/'active.json',{'enabled':False,'reason':'participant changed'})
 return engine.artifact_profile
