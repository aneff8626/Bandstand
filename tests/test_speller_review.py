import copy
import unittest
from unittest.mock import patch
import numpy as np
from speller_review import timewise_report,trial_view,feature_rows
from speller import decode

class ReviewTests(unittest.TestCase):
    def fixture(self):
        rng=np.random.default_rng(17);times=np.arange(-.2,.8,1/256);trials=[]
        for group,target in enumerate([0,8,16,24,32,4]):
            for rep in range(5):
                for flash in range(12):
                    attended=flash in (target//6,6+target%6)
                    wave=rng.normal(0,.2,len(times))+attended*8*((times>=.3)&(times<.35))
                    trials.append(dict(index=len(trials),times=times.tolist(),condition_index=int(attended),
                        speller=dict(phase='calibration',group=group,target=target,line=flash),
                        channel_trials={'TP9':dict(accepted=True,wave=wave.tolist())}))
        return trials
    def test_known_latency_and_missing_electrode(self):
        result=timewise_report(self.fixture());points=result['channels']['TP9']
        peak=next(p for p in points if p['start_ms']==300)
        self.assertEqual(peak['correct'],6);self.assertEqual(peak['decoded'],6)
        self.assertEqual(peak['auc'],1)
        self.assertTrue(all(p['accuracy'] is None for p in result['channels']['AF7']))
        self.assertLess(np.mean([p['accuracy'] for p in points if p['end_ms']<=0]),.3)
    def test_held_out_letter_never_enters_fit(self):
        import speller_review
        actual=speller_review.channel_model;seen=[]
        def fit(x,y,*args):
            self.assertEqual(len(x),5*60);seen.append(len(x));return actual(x,y,*args)
        with patch.object(speller_review,'channel_model',fit):timewise_report(self.fixture())
        self.assertEqual(len(seen),6*20)
    def test_review_excludes_inference_and_rejected_wave(self):
        trials=self.fixture();trials[0]['channel_trials']['TP9']['accepted']=False
        bad=copy.deepcopy(trials[0]);bad['speller']['phase']='spelling';trials.append(bad)
        view=trial_view(trials,0);self.assertEqual(view['total'],360);self.assertIsNone(view['channels']['TP9']['wave'])
        self.assertNotIn('TP9',feature_rows(trials)[0]['features'])
        self.assertFalse(timewise_report(trials[:120])['available'])
    def test_test_targets_do_not_change_predictions(self):
        rows=feature_rows(self.fixture());test=[r for r in rows if r['group']==0]
        model={'TP9':(np.zeros(20),np.ones(20),np.ones(20),0)}
        before=decode(test,model)
        for row in test:row['target']=35
        self.assertEqual(before,decode(test,model))

class SingleTrialSpectralTests(unittest.TestCase):
    def test_single_trial_keeps_pre_event_normalization(self):
        from test_ersp import fixture
        from ersp import compute_erp,FREQUENCIES,TIMES
        trials,s,data=fixture();r=compute_erp([trials[1]],s,data)
        a,b=r['channels']['AF7']['groups'];self.assertEqual(a['n'],0);self.assertEqual(b['n'],1)
        self.assertFalse(np.any(r['channels']['AF7']['significant']))
        k=list(FREQUENCIES).index(10);j=int(np.argmin(abs(TIMES-.35)))
        self.assertGreater(b['mean'][k][j],8)

class SurveyIntervalTests(unittest.TestCase):
    def test_intervals_use_saved_items_and_omit_single_item_domains(self):
        import tempfile
        from personal import PersonalActivities
        with tempfile.TemporaryDirectory() as tmp:
            p=PersonalActivities(tmp)
            items=[dict(domain='A',reverse=False)]*3+[dict(domain='B',reverse=False)]
            p.write(p.root/'record-test.json',dict(kind='enneagram',questionnaire_items=items,answers=[2,3,4,5]))
            record=p.history()[0]
            self.assertEqual(record['survey_intervals']['A'],[1,5])
            self.assertNotIn('B',record['survey_intervals'])
