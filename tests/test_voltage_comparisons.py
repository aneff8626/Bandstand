import unittest
import numpy as np
from scipy.stats import ttest_ind, ttest_1samp, ttest_rel, false_discovery_control
from point_statistics import voltage_statistics, saved_voltage_statistics
from speller import flash_offsets


class VoltageComparisonTests(unittest.TestCase):
    def setUp(self):
        rng=np.random.default_rng(637)
        self.times=np.arange(-.2,.8,.01)
        self.a=rng.normal(size=(20,100))
        self.b=rng.normal(size=(25,100))
        self.a[:,40:48]+=2.2
        self.labels=['A','B']

    def test_welch_and_fdr_family(self):
        rows={'AF7':[self.a,self.b], 'AF8':[self.b,self.a], 'TP9':[[],[]]}
        report=voltage_statistics(self.times,rows,self.labels,.201,.267)
        result=report['channels']['AF7']
        ref=ttest_ind(self.a[:,40:48].mean(1),self.b[:,40:48].mean(1),equal_var=False)
        self.assertAlmostEqual(result['stats']['p'],ref.pvalue,places=11)
        p=ttest_ind(self.a,self.b,equal_var=False,axis=0).pvalue
        q=false_discovery_control(np.r_[p,p,np.ones(100)])
        self.assertEqual(report['family_size'],300)
        self.assertEqual(result['bh'],np.flatnonzero(q[:100]<.05).tolist())
        self.assertEqual(result['none'],np.flatnonzero(p<.05).tolist())
        self.assertEqual(report['channels']['TP9']['tested'],0)

    def test_artifact_pre_cue_and_click(self):
        row=voltage_statistics(self.times,{'x':[self.a]},self.labels,.202,.202,True,True,False)['channels']['x']
        np.testing.assert_allclose(row['values'][0],self.a[:,40])
        self.assertAlmostEqual(row['stats']['p'],ttest_1samp(self.a[:,40],0).pvalue,places=11)
        self.assertNotIn('bh',row)

    def test_calibration_blocks_not_overlapping_flashes(self):
        rows=[dict(condition_index=j,times=self.times.tolist(),speller={'phase':'calibration','group':i},
                   channel_trials={'AF7':{'wave':arr[i].tolist(),'accepted':True}})
              for i in range(20) for j,arr in enumerate((self.a,self.b)) for _ in range(6 if j else 12)]
        session=dict(mode='erp',protocol='speller',conditions=self.labels,channels=['AF7'])
        params={'low':.2,'high':.27}
        out=saved_voltage_statistics(rows,session,params.get)['channels']['AF7']
        self.assertEqual(out['n'],[20,20])
        expected=ttest_rel(self.a[:,40:48].mean(1),self.b[:20,40:48].mean(1))
        self.assertAlmostEqual(out['stats']['p'],expected.pvalue,places=11)

    def test_following_flashes_use_each_event_condition(self):
        events=[dict(index=i,onset=10+i*.31,kind='stimulus',condition_index=i%2,speller={'phase':'calibration'}) for i in range(4)]
        self.assertEqual(flash_offsets(events,0,True),([.31,.62],[1,0]))
        self.assertEqual(flash_offsets(events,3,True),([],[]))
