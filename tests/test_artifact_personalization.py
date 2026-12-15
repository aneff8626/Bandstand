import unittest,tempfile,json,sys,threading
from pathlib import Path
from types import SimpleNamespace
import numpy as np
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import artifact_personalization as ap

class PersonalizationTests(unittest.TestCase):
 def setUp(self):self.tmp=tempfile.TemporaryDirectory();self.root=Path(self.tmp.name);(self.root/'developer').mkdir()
 def tearDown(self):self.tmp.cleanup()
 def recording(self,ident,subject='',amplitude=150):
  rng=np.random.default_rng(42);t=np.arange(0,21,1/256);x=rng.normal(0,2,(len(t),4));cues=[];observed=[]
  for i,onset in enumerate([3.,7.,11.,15.,19.]):
   signal=np.exp(-((t-onset-.25)/.10)**2)*amplitude;x[:,1]+=signal;x[:,2]+=signal*.8
   for active,at in [(True,onset),(False,onset+.15)]:
    k=len(cues);cues.append(dict(index=k,onset=at,duration=.15 if active else 3.85,active=active,transition=active,action='blink',repetition=i+1));observed.append(dict(index=k,displayed_at=at))
  r=dict(id=ident,source='live',channels=ap.CHANNELS,requested_action='blink',participant={'subject_id':subject},cues=cues,displayed_cues=observed,stopped_at=21)
  p=self.root/'developer'/ident;p.with_suffix('.json').write_text(json.dumps(r));np.savez_compressed(p.with_suffix('.npz'),times=t,raw=x)
  return p
 def test_default_and_legacy_never_autoactivate(self):
  (self.root/'artifact_profile.json').write_text(json.dumps({'version':2,'rules':{}}))
  self.assertIsNone(ap.load_active(self.root))
 def test_evaluation_is_held_out_and_not_activation(self):
  self.recording('one');result=ap.evaluate(self.root,'one');c=result['comparisons']['blink']
  self.assertTrue(c['available']);self.assertEqual(c['split'],'group');self.assertEqual(c['personalized']['tp']+c['personalized']['fn'],5);self.assertEqual(c['personalized']['tn']+c['personalized']['fp'],5)
  self.assertIsNone(ap.load_active(self.root));self.assertTrue(result['candidate'])
  model=ap.activate(self.root,result['candidate']);self.assertEqual(ap.load_active(self.root),model)
 def test_named_pool_does_not_mix_people_or_unnamed(self):
  self.recording('one','A');self.recording('two','A');self.recording('other','B');self.recording('unnamed')
  result=ap.evaluate(self.root,'two');self.assertEqual(result['sessions'],2);self.assertEqual(result['comparisons']['blink']['split'],'session')
  self.assertEqual(ap.evaluate(self.root,'unnamed')['sessions'],1)
 def test_deleted_source_cannot_activate(self):
  p=self.recording('one');r=ap.evaluate(self.root,'one');p.with_suffix('.npz').unlink()
  with self.assertRaisesRegex(ValueError,'deleted'):ap.activate(self.root,r['candidate'])
 def test_bad_signal_abstains_preserves_contact_flag(self):
  t=np.arange(128)/256;flags=[dict(label='signal clipping')];profile=dict(method='local-linear-v1',models={})
  self.assertEqual(ap.apply_profile(np.ones((128,4))*1000,t,profile,flags),flags)
 def test_missing_cues_no_fabricated_accuracy(self):
  p=self.recording('one');r=json.loads(p.with_suffix('.json').read_text());r['displayed_cues']=[];p.with_suffix('.json').write_text(json.dumps(r))
  result=ap.evaluate(self.root,'one');self.assertIsNone(result['candidate']);self.assertFalse(result['comparisons']['blink']['available'])
 def test_model_tamper_rejected(self):
  self.recording('one');r=ap.evaluate(self.root,'one');p=ap.folder(self.root)/(r['candidate']+'.json');c=json.loads(p.read_text());c['model']['models']['blink']['intercept']+=100;p.write_text(json.dumps(c))
  with self.assertRaisesRegex(ValueError,'integrity'):ap.activate(self.root,r['candidate'])
 def test_restore_and_participant_change(self):
  self.recording('one','A');r=ap.evaluate(self.root,'one');model=ap.activate(self.root,r['candidate'])
  e=SimpleNamespace(lock=threading.RLock(),artifact_profile=model,developer=SimpleNamespace(root=self.root/'developer',current=None),typing=SimpleNamespace(running=False),personal=SimpleNamespace(current=None),session=None)
  self.assertIsNone(ap.select_participant(e,{'subject_id':'B'}));self.assertIsNone(ap.load_active(self.root))
  e.artifact_profile=ap.activate(self.root,r['candidate']);ap.request(e,{'action':'restore'});self.assertIsNone(e.artifact_profile);self.assertIsNone(ap.load_active(self.root))
 def test_training_groups_do_not_cross_test(self):
  self.recording('one');seen=[];original=ap.fit
  def track(X,y):seen.append((len(X),sum(y)));return original(X,y)
  ap.fit=track
  try:ap.evaluate(self.root,'one')
  finally:ap.fit=original
  self.assertEqual(len(seen),6);self.assertTrue(all(n<seen[-1][0] for n,_ in seen[:-1]))
 def test_busy_activation_rejected(self):
  e=SimpleNamespace(lock=threading.RLock(),developer=SimpleNamespace(root=self.root/'developer',current={'id':'recording'}),typing=SimpleNamespace(running=False),personal=SimpleNamespace(current=None),session=None)
  with self.assertRaisesRegex(ValueError,'Finish recording'):ap.request(e,{'action':'restore'})

if __name__=='__main__':unittest.main()

class OcularSafetyTests(unittest.TestCase):
 def test_background_score_cannot_create_ocular_annotation(self):
  t=np.arange(128)/256;x=np.random.default_rng(18).normal(0,3,(128,4))
  m={'center':[0]*28,'scale':[1]*28,'weight':[0]*28,'intercept':100}
  p={'method':'local-linear-v1','models':{'blink':m}}
  noise=[dict(label='Contact / electrode noise',kind='noise',channels=['TP9'],onset=0,offset=.49)]
  self.assertEqual(ap.apply_profile(x,t,p,noise),noise)
  self.assertFalse(ap.supported_prediction('blink',m,ap.features(x,t),noise))
 def test_personal_eyes_reuse_transient_bounds(self):
  t=np.arange(128)/256;x=np.random.default_rng(18).normal(0,3,(128,4))
  m={'center':[0]*28,'scale':[1]*28,'weight':[0]*28,'intercept':100}
  p={'method':'local-linear-v1','models':{'blink':m}}
  event=dict(label='possible eye movement (blink / vertical saccade unresolved)',kind='ocular',channels=['AF7','AF8'],onset=.12,offset=.25)
  result=ap.apply_profile(x,t,p,[event]);self.assertEqual(len(result),1);self.assertEqual(result[0]['onset'],.12);self.assertEqual(result[0]['offset'],.25)
 def test_old_ungated_candidate_requires_reevaluation(self):
  import hashlib
  with tempfile.TemporaryDirectory() as d:
   model={'method':'local-linear-v1','version':3,'contract':ap.CONTRACT,'models':{}}
   key=hashlib.sha256(json.dumps(model,sort_keys=True).encode()).hexdigest();p=ap.folder(d)
   ap.write_json(p/'active-model.json',model);ap.write_json(p/'active.json',{'enabled':True,'sha256':key});ap.write_json(p/(key+'.json'),{'model':model})
   self.assertIsNone(ap.load_active(d))
   with self.assertRaisesRegex(ValueError,'reevaluation'):ap.activate(d,key)
