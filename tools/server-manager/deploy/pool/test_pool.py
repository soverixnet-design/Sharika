import unittest
from render import render

class PoolTest(unittest.TestCase):
    def test_routes_only_owned_nodes_and_preserves_shared_origins(self):
        settings = {"node_zone":"nodes.example.org","trusted_nodes":{},
                    "listeners":{k:k+".example.org" for k in ("api","voice","games")},
                    "existing_voice_host":"rtc-primary.example.org"}
        inventory = {"servers":[{"address":"a.nodes.example.org","service":"Multiple"},
                                {"address":"b.nodes.example.org","service":"Voice"},
                                {"address":"outsider.example.org","service":"Multiple"}]}
        result = render(inventory,settings)
        self.assertIn("https://voice-a.nodes.example.org",result)
        self.assertIn("https://voice-b.nodes.example.org",result)
        self.assertNotIn("games-b",result)
        self.assertNotIn("outsider",result)
        self.assertIn("https://sharika-api-staging.soverixnet.workers.dev",result)
        self.assertEqual(result.count("lb_retries 0"),3)
        settings["existing_voice_host"]="voice.example.org"
        with self.assertRaises(ValueError): render(inventory,settings)
