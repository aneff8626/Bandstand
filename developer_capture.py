"""Local labeled examples for developer review; does not train automatically."""
import time, json, uuid
from pathlib import Path
import numpy as np
from analysis import CHANNELS, FS, artifacts
from artifact_protocol import identification_plan

MOVEMENT_CONDITIONS={'eyes':['look_'+d for d in ('left','right','up','down')],
 'head_rotation':['head_'+d for d in ('left','right','up','down')],
 'tongue_movement':['tongue_'+d for d in ('left','right','up','down','out_pressed','out_open')]}

ACTIONS={
 'eyes':'Follow each direction cue with your eyes; return to center when instructed.',
 'free_recording':'Unlabeled recording. The participant will describe the action afterward.',
 'tongue_movement':'Move your tongue gently left and right inside your closed mouth. Keep your jaw, head and eyes still.',
 'jaw_clench':'Gently clench your jaw for one second, relax for one second, and repeat. Keep your head and eyes still.',
 'saccade':'Keep your head still. Alternate your gaze between the left and right targets, about once per second.',
 'blink':'Look at the center target. Blink once every two seconds; relax your jaw and keep your head still.',
 'head_rotation':'Slowly turn your head left and right within a comfortable range. Keep your jaw relaxed.',
 'look_up_down':'Keep your head still. Alternate your gaze between the upper and lower targets, about once per second.'}

# Explicit directions and sustained actions, interleaved with return-to-rest cues.
ACTIONS.update({**{f'look_{d}':f'At the first tone, look {d} without moving your head. At the second tone, return to the center.' for d in ('up','down','left','right')},
 'smile':'At the first tone, smile. Hold until the second tone, then relax your face.',
 'talking':'At the first tone, say the days of the week. At the second tone, stop and relax.',
 'jaw_clench':'At the first tone, gently clench your jaw. Hold until the second tone, then release. Stop if uncomfortable.'})

ACTIONS.update({**{f'head_{d}':f'Turn your head {d}; return to the center at the second cue.' for d in ('left','right','up','down')},
 **{f'tongue_{d}':f'Move your tongue {d}; relax at the second cue.' for d in ('left','right','up','down')},
 'tongue_out_pressed':'Extend your tongue with your lips gently touching it; relax at the second cue.',
 'tongue_out_open':'Extend your tongue with your lips apart; relax at the second cue.'})

def action_label(action):
 if action.startswith('head_') and action!='head_rotation':return 'Turn '+action[5:]
 if action=='tongue_out_pressed':return 'Tongue out · lips touching'
 if action=='tongue_out_open':return 'Tongue out · lips apart'
 if action.startswith('tongue_') and action!='tongue_movement':return 'Tongue '+action[7:]
 return {'blink':'Blink','jaw_clench':'Clench','smile':'Smile','talking':'Count aloud','head_rotation':'Turn left and right','tongue_movement':'Move your tongue'}.get(action,'Look '+action.removeprefix('look_'))

def cue_plan(action,onset,guided=False):
 if guided in ('identification-v4','identification-v5','identification-v6'):return identification_plan(action,onset,MOVEMENT_CONDITIONS,action_label,visual_speech=guided=='identification-v6')
 if guided=='grouped-v3' and action in MOVEMENT_CONDITIONS:
  rows=[]
  for repetition in range(3):
   for condition in MOVEMENT_CONDITIONS[action]:
    label=action_label(condition);release='Relax' if condition.startswith('tongue_') else 'Center'
    for copy,active,transition in [(label,True,True),(label,True,False),(release,False,True),('Ready',False,False),('Set',False,False)]:
     i=len(rows);rows.append(dict(index=i,onset=onset+i,label=copy,action=condition,repetition=repetition+1,target=condition[5:] if condition.startswith('look_') and active else 'center',active=active,transition=transition))
  for row in rows[-2:]:row.update(label='Relax',active=False,transition=False,target='center')
  return rows
 if guided:
  label=action_label(action)
  release='Center' if action.startswith(('look_','head_')) else 'Relax' if action.startswith('tongue_') else 'Stop'
  target=action.removeprefix('look_') if action.startswith('look_') else 'center'
  pattern=[(label,True,True),('Relax',False,False),('Ready',False,False),('Set',False,False)] if action=='blink' else [(label,True,True),(label,True,False),(release,False,True),('Ready',False,False),('Set',False,False)]
  rows=[]
  for cycle in range(5):
   for label,active,transition in pattern:
    i=len(rows)
    copy=str(cycle*2+(i%5)+1) if action=='talking' and guided=='grouped-v3' and active else label
    rows.append(dict(index=i,onset=onset+i,label=copy,target=target if active else 'center',active=active,transition=transition or (action=='talking' and guided=='grouped-v3' and active)))
  # The final repetition ends with a stop, not a countdown to a sixth action.
  for row in rows[-2:]:row.update(label='Relax',active=False,transition=False,target='center')
  return rows
 if action=='free_recording':return []
 if action.startswith('look_') and action!='look_up_down' or action in ('smile','talking','jaw_clench'):
  active_label={'smile':'Smile','talking':'Say the days of the week','jaw_clench':'Gently clench'}.get(action,'Look '+action.removeprefix('look_').upper())
  target=action.removeprefix('look_') if action.startswith('look_') else 'center'
  return [dict(index=i,onset=onset+i,label=active_label if i%4<2 else 'Release · return to center',target=target if i%4<2 else 'center',active=i%4<2,transition=i%2==0) for i in range(20)]
 if action=='blink':
  return [dict(index=i,onset=onset+i, label=('Blink '+str(i//2+1)+' / 10') if i%2==0 else 'Eyes open · relax',target='center',active=i%2==0,transition=i%2==0) for i in range(20)]
 pairs={'look_up_down':('Look UP','Look DOWN','up','down'),'saccade':('Look LEFT','Look RIGHT','left','right'),'jaw_clench':('Gently CLENCH','RELAX','center','center'),'tongue_movement':('Tongue LEFT','Tongue RIGHT','center','center'),'head_rotation':('Turn head LEFT','Turn head RIGHT','center','center')}
 labels=pairs[action]
 return [dict(index=i,onset=onset+i,label=labels[i%2],target=labels[2+i%2] if action in ('look_up_down','saccade') else 'center') for i in range(20)]

class DeveloperCapture:
 def __init__(self,root,data_dir=None):
  self.root=(Path(data_dir) if data_dir is not None else Path(root)/'data')/'developer';self.current=None;self.rows=[];self.motion=[];self.last=None
 def start(self,action,source,running=False,metadata=None,guided=False,reading_seconds=0,annotation_profile=None,athena=False):
  if running:raise ValueError('Finish the experiment before developer calibration.')
  if self.current:raise ValueError('A calibration example is already recording.')
  if source!='live':raise ValueError('Developer calibration requires live headset data.')
  if action not in ACTIONS:raise ValueError('Choose a supported action.')
  if action.startswith(('head_','tongue_')) and action not in ('head_rotation','tongue_movement'):guided=True
  metadata=metadata or {}
  if not isinstance(metadata,dict):raise ValueError('Invalid participant data')
  context={key:metadata.get(key,'') for key in ('subject_id','experiment_session_id')}
  if any(not isinstance(v,str) or len(v)>120 for v in context.values()):raise ValueError('Participant fields must be short text')
  ident=context['experiment_session_id']
  if ident:
   import re
   if not re.fullmatch(r'[A-Za-z0-9-]{1,100}',ident) or not (self.root.parent/ident/'session.json').is_file():raise ValueError('Choose an existing experiment session')
  delay=0
  if guided=='identification-v5':
   delay=float(reading_seconds)
   if not np.isfinite(delay):raise ValueError('Invalid reading duration')
   delay=max(6,min(30,delay))
  start=time.time();self.rows=[];self.preview_notched=[];self.motion=[];self.annotation_profile=annotation_profile
  self.current=dict(id=time.strftime('%Y%m%d-%H%M%S')+'-'+uuid.uuid4().hex[:6],action=action,source=source,athena=athena,started=start,action_onset=start+8,ends=start+28,instruction=ACTIONS[action])
  if action=='free_recording':self.current.update(action_onset=start,ends=start+600)
  if guided in ('identification-v4','identification-v6'):self.current['action_onset']=start+4
  if guided=='identification-v5':
   self.current.update(reading_seconds=delay,quiet_started=start+delay,action_onset=start+delay+4)
  self.current['cues']=cue_plan(action,self.current['action_onset'],guided=guided);self.current['displayed_cues']=[]
  self.current['participant']=context
  if guided:
   self.current.update(ends=self.current['cues'][-1]['onset']+self.current['cues'][-1].get('duration',1),presentation=guided if isinstance(guided,str) else 'guided-v2',instruction=('When the screen says Blink, blink once.' if action=='blink' else 'After Ready and Set, '+self.current['cues'][0]['label'].lower()+' until '+self.current['cues'][2]['label']+'. Return to rest between actions.'))
  self.root.mkdir(parents=True,exist_ok=True)
  (self.root/(self.current['id']+'.pending.json')).write_text(json.dumps(self.current,indent=2))
  return self.status()
 def cue(self,body):
  c=self.current
  if not c or body.get('capture_id')!=c['id']:return {'ok':False}
  i=body.get('index')
  if not isinstance(i,int) or not 0<=i<len(c['cues']):raise ValueError('Invalid cue index')
  if not any(v['index']==i for v in c['displayed_cues']):
   c['displayed_cues'].append(dict(index=i,displayed_at=float(body['displayed_at']),received_at=time.time(),planned_at=c['cues'][i]['onset'],label=c['cues'][i]['label'],speech_prompt=body.get('speech_prompt') if body.get('speech_prompt') in ('requested','unavailable') else None))
  return {'ok':True}
 def add(self,times,raw,filtered,notched=None):
  if not self.current:return
  for i,(t,r,f) in enumerate(zip(times,raw,filtered)):
   if self.current['started']<=t<=self.current['ends']:
    self.rows.append([float(t),*r,*f])
    # Reuse the headset notch without filtering the entire session on each redraw.
    if notched is not None:self.preview_notched.append(notched[i].tolist())
 def add_motion(self,body):
  if self.current:self.motion.append(body)
 def status(self):
  if self.current and time.time()>=self.current['ends']:self.finish()
  c=self.current
  return dict(recording=bool(c),capture=c,phase=('rest' if time.time()<c['action_onset'] else 'action') if c else None,remaining=max(0, (c['action_onset'] if time.time()<c['action_onset'] else c['ends'])-time.time()) if c else 0,last=self.last)
 def live_results(self,identifier,selection=None,notch=True):
  from artifact_preview import preview_artifact
  c=self.current or self.last
  if not c or c['id']!=identifier:return None
  key=(identifier,len(self.rows)//(2*FS),self.current is None,selection,notch)
  if getattr(self,'_live_result_key',None)==key:return self._live_result_cache
  result=preview_artifact(c,self.rows,selection,notch=notch,notched=self.preview_notched)
  self._live_result_key=key;self._live_result_cache=result
  return result
 def finish(self,cancel=False):
  if not self.current:return self.last
  c=self.current;self.current=None
  c['stopped_at']=min(c['ends'],time.time())
  if c['action']=='free_recording':c['ends']=min(c['ends'],time.time())
  x=np.asarray(self.rows,float).reshape(-1,9)
  summary={**c,'requested_action':c['action'],'cancelled':cancel,'samples':len(x),'channels':CHANNELS,'timing':'Software cue; labels describe requested actions, not verified behavior. BLE receive-anchored EEG clock.'}
  for name,start,end in [('rest',c.get('quiet_started',c['started']),c['action_onset']),('action',c['action_onset'],c['ends'])]:
   seg=x[(x[:,0]>=start)&(x[:,0]<end)] if len(x) else x
   metrics={'samples':len(seg),'expected_samples':round((end-start)*FS),'usable':len(seg)>1 and end>start and len(seg)>=.9*(end-start)*FS and bool(np.isfinite(seg).all()) and not bool(np.any(np.diff(seg[:,0])>1.75/FS))}
   if metrics['usable']:
    raw=seg[:,1:5];center=raw-raw.mean(0);freq=np.fft.rfftfreq(len(raw),1/FS);spectrum=np.abs(np.fft.rfft(center,axis=0))**2
    metrics.update(peak_to_peak_uv=np.ptp(raw,axis=0).tolist(),std_uv=np.std(raw,axis=0).tolist(),high_frequency_fraction=(spectrum[(freq>=25)&(freq<=45)].sum(0)/np.maximum(spectrum[(freq>=1)&(freq<=45)].sum(0),1e-12)).tolist(),frontal_correlation=float(np.corrcoef(raw[:,1:3].T)[0,1]) if np.min(np.std(raw[:,1:3],axis=0))>0 else None,detector_flags=artifacts(raw,seg[:,0]),gaps=int(np.sum(np.diff(seg[:,0])>1.75/FS)))
   summary[name]=metrics
  if summary['rest']['usable'] and summary['action']['usable']:
   summary['std_ratio_action_to_rest']=(np.asarray(summary['action']['std_uv'])/np.maximum(summary['rest']['std_uv'],1e-6)).tolist()
  from live_artifacts import detect_events
  summary['annotation_model']='personalized' if getattr(self,'annotation_profile',None) else 'default'
  summary['artifact_annotations']=[]
  from artifact_personalization import motion_lookup
  eyes=c['action']=='eyes' or c['action'].startswith('look_')
  athena=c.get('athena',False)
  motion=motion_lookup(self.motion)
  recent={}
  # Short transitions often straddle disjoint half-second blocks. Match
  # live refresh spacing for eye tasks, merging overlapping detections.
  for start in range(0,len(x)-FS//2+1,FS//16 if eyes else FS//2):
   block=x[start:start+FS//2]
   events=detect_events(block[:,1:5],block[:,0],{'clip':724.9 if athena else 995.},
                        profile=self.annotation_profile,motion=motion(block[-1,0]),athena=athena)
   for e in events:
    key=e['label'],tuple(e['channels'])
    old=recent.get(key)
    if eyes and old and e['onset']<=old['offset']+.08:
     old['offset']=max(old['offset'],e['offset'])
     old['onset']=min(old['onset'],e['onset'])
    else:
     summary['artifact_annotations'].append(e)
     recent[key]=e
  dest=self.root/c['id'];np.savez_compressed(str(dest)+'.npz',times=x[:,0],raw=x[:,1:5],filtered=x[:,5:9])
  Path(str(dest)+'.motion.json').write_text(json.dumps(self.motion))
  Path(str(dest)+'.json').write_text(json.dumps(summary,indent=2,allow_nan=False))
  pending=self.root/(c['id']+'.pending.json')
  if pending.exists():pending.unlink()
  self.last={**summary,'file':str(dest)+'.json'};return self.last
