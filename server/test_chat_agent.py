import unittest
from unittest.mock import patch

from server.services import chat_service


class FarmAgentTests(unittest.TestCase):
    def test_runs_read_only_tool_and_returns_model_output(self):
        context = {
            "forecast": [{"date": "2026-12-12", "rain_mm": 4}],
        }
        first_response = {
            "steps": [
                {
                    "type": "function_call",
                    "id": "call-1",
                    "name": "get_forecast",
                    "arguments": {},
                }
            ]
        }
        final_response = {
            "steps": [
                {
                    "type": "model_output",
                    "content": [{"type": "text", "text": "Rain is expected."}],
                }
            ]
        }

        with (
            patch.object(chat_service, "GEMINI_API_KEY", "test-key"),
            patch.object(chat_service, "GEMINI_MODEL", "gemini-3.5-flash-lite"),
            patch.object(
                chat_service,
                "_post_agent_interaction",
                side_effect=[first_response, final_response],
            ) as post,
        ):
            result = chat_service._run_farm_agent("Will it rain?", [], context, 100)

        self.assertEqual(result, "Rain is expected.")
        final_input = post.call_args_list[1].args[0]["input"]
        self.assertEqual(final_input[-1]["type"], "function_result")
        self.assertEqual(final_input[-1]["name"], "get_forecast")
        self.assertIn('"rain_mm":4', final_input[-1]["result"][0]["text"])
        self.assertFalse(post.call_args_list[0].args[0]["store"])

    def test_rejects_unknown_tool_without_running_it(self):
        result = chat_service._tool_result("delete_user", {}, {})

        self.assertEqual(result, {"error": "Tool is not available."})


if __name__ == "__main__":
    unittest.main()
