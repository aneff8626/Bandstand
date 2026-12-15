import unittest
from personal_completion import personal_completion
class CompletionTests(unittest.TestCase):
 def test_questionnaire_timeout_is_not_target(self):
  r=dict(kind='big5',created=100,ended=110,plan=[['Questionnaire',1800]],answers=[3]*50,clips=[{'time':t,'power':{}} for t in [102,104,106,108,110]])
  c=personal_completion(r);self.assertEqual(c['eeg_percent'],100);self.assertEqual(c['survey_percent'],100)
 def test_legacy_and_unknown(self):
  self.assertEqual(personal_completion(dict(kind='enneagram',answers=[3]*9))['survey_percent'],100)
  self.assertIsNone(personal_completion(dict(kind='extraversion',answers=[3]*10))['eeg_percent'])
 def test_missing_and_overlapping_clips(self):
  c=personal_completion(dict(kind='big5',created=100,ended=110,answers=[3,None],clips=[{'time':102},{'time':102},{'time':103},{'time':108}]))
  self.assertEqual(c['recorded_seconds'],5);self.assertEqual(c['survey_percent'],50)
 def test_fixed_plan_and_threshold(self):
  c=personal_completion(dict(kind='eeg_profile',created=0,ended=45,plan=[['Rest',60]],clips=[{'time':i*2} for i in range(1,23)]))
  self.assertLess(c['eeg_percent'],75)
 def test_matrix_administration(self):
  c=personal_completion(dict(kind='matrix',matrix_plan=[1]*15,matrix_state={'stage':'test','index':12}))
  self.assertEqual(c['survey_percent'],80)
