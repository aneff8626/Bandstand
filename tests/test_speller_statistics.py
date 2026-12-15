import unittest
import numpy as np
from scipy.stats import ttest_rel, t
from speller_statistics import calibration_flashes, flash_summary, paired_waves, paired_compare, block_summary
from point_statistics import point_statistics


class SpellerStatisticsTests(unittest.TestCase):
    def records(self):
        rng=np.random.default_rng(402)
        return [dict(index=g*12+c*6+r,condition_index=c,times=[-.1,0,.3],
                     speller=dict(phase='calibration',group=g),
                     channel_trials={'TP9':dict(accepted=True,wave=(rng.normal(size=3)+c*.5).tolist())})
                for g in range(8) for c in range(2) for r in range(6)]

    def test_paired_test_and_interval_match_scipy(self):
        a,b=paired_waves(self.records(),'TP9')
        for k in range(3):
            result=paired_compare(a[:,k],b[:,k]);reference=ttest_rel(a[:,k],b[:,k])
            self.assertAlmostEqual(result['p'],reference.pvalue,places=12)
            self.assertAlmostEqual(result['t'],reference.statistic,places=12)
        np.testing.assert_allclose(block_summary(a)['ci95'],a.std(0,ddof=1)/np.sqrt(8)*t.ppf(.975,7))

    def test_duplicate_flashes_do_not_inflate_precision(self):
        records=self.records();s=dict(mode='erp',protocol='speller',channels=['TP9'],conditions=['Unattended','Attended'])
        original=point_statistics(records,s,-100,300,correction='bh')
        duplicated=point_statistics(records*5,s,-100,300,correction='bh')
        for a,b in zip(original['channels']['TP9']['points'],duplicated['channels']['TP9']['points']):
            self.assertEqual(a['n'],b['n'])
            np.testing.assert_allclose(a['means'],b['means'],atol=1e-14)
            self.assertAlmostEqual(a['p'],b['p'],places=12)
            self.assertAlmostEqual(a['adjusted_p'],b['adjusted_p'],places=12)
        self.assertTrue(all(p['n']==[8,8] for p in original['channels']['TP9']['points']))

    def test_missing_pair_bad_channel_and_spelling_are_excluded(self):
        records=self.records()
        for r in records:
            if r['speller']['group']==0:r['speller']['phase']='spelling'
            if r['speller']['group']==1 and r['condition_index']==1:r['channel_trials']['TP9']['accepted']=False
        a,b=paired_waves(records,'TP9');self.assertEqual(len(a),6);self.assertEqual(len(b),6)
        self.assertEqual(len(paired_waves(records,'AF7')[0]),0)
        self.assertFalse(paired_compare([1,2],[2,3])['ready'])
        self.assertIsNone(block_summary(a[:1])['ci95'])
        np.testing.assert_allclose(block_summary(a[:2])['ci95'],a[:2].std(0,ddof=1)/np.sqrt(2)*t.ppf(.975,1))

    def test_unpaired_letters_display_but_do_not_enter_tests(self):
        records=self.records()
        for r in records:
            if r['speller']['group']==0 and r['condition_index']==1:
                r['channel_trials']['TP9']['accepted']=False
        a,b=calibration_flashes(records,'TP9')
        self.assertEqual([len(a),len(b)],[48,42])
        self.assertEqual([flash_summary(group)['letters'] for group in (a,b)],[8,7])
        expected=[r['channel_trials']['TP9']['wave'] for r in records if r['condition_index']==0]
        np.testing.assert_allclose(flash_summary(a)['mean'],np.mean(expected,0))
        for arr,ref in zip(paired_waves(records,'TP9'),paired_waves(records[12:],'TP9')):
            self.assertEqual(len(arr),7)
            np.testing.assert_allclose(arr,ref)

    def test_unequal_counts_cluster_interval_and_unknown_letter(self):
        rows=[(i,g,np.array([v],float)) for i,(g,v) in enumerate([(0,1),(0,2),(0,3),(1,7),(2,12)])]
        result=flash_summary(rows)
        self.assertEqual(result['mean'],[5.0])
        omitted=np.array([9.5,4.5,3.25])
        se=np.sqrt(2/3 * np.sum((omitted-omitted.mean())**2))
        self.assertAlmostEqual(result['ci95'][0],se*t.ppf(.975,2),places=8)
        self.assertIsNone(flash_summary(rows[:3])['ci95'])
        unknown=flash_summary(rows+[(5,None,np.array([5.]))])
        self.assertEqual(unknown['n'],6)
        self.assertIsNone(unknown['ci95'])

    def test_unpaired_accepted_flashes_in_live_and_saved_plots(self):
        import threading
        from engine import Engine
        from speller import request
        e=Engine.__new__(Engine)
        e.lock=threading.RLock()
        e.session=dict(protocol='speller',mode='erp',channels=['TP9'],conditions=['A','B'],
                       minimum=3,metric='amplitude',window=[.2,.4])
        e.events=[];e.pending=[];e.revision=0;e.cache_revision=None;e.source='live'
        e.process_pending=lambda:None
        e.trials=self.records()[:12]
        for r in e.trials:
            i=r['index']
            r['speller']['group']=1 if i>=10 else 0
            r.update(accepted=False,wave=[],condition='test',feature=None,tf=None,reasons=[])
            r['channel_trials']['TP9'].update(accepted=i<6 or i>=10,feature=0,reasons=[])
            e.events.append(dict(kind='stimulus',index=i,onset=i*.25,speller=r['speller']))
        live=request(e,{'action':'status'})['channels']['TP9']
        saved=e.analysis()['channels']['TP9']['groups']
        for i,g in enumerate(saved):
            self.assertEqual(g['paired_letters'],0)
            self.assertEqual(g['features'],[])
            self.assertEqual(g['erp']['n'],[6,2][i])
            self.assertEqual(g['erp']['mean'],live[i]['mean'])
            self.assertEqual(len(g['recent']),g['erp']['n'])
            np.testing.assert_allclose(g['erp']['mean'],np.mean([t['wave'] for t in g['recent']],axis=0))
