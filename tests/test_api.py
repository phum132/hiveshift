from fastapi.testclient import TestClient

from hiveshift.server import app


def test_sessions_do_not_share_clock():
    client = TestClient(app)
    assert client.get("/health").json() == {"status": "ok"}
    with client.websocket_connect("/ws") as a, client.websocket_connect("/ws") as b:
        a.send_json({"op": "reset", "count": 25, "warmup": 10})
        state = a.receive_json()
        assert len(state["bots"]) == 25 and state["t"] == 10 and "floor" in state
        b.send_json({"op": "reset", "count": 161})
        assert "error" in b.receive_json()
        b.send_json({"op": "next"})
        assert b.receive_json()["t"] == 0
        a.send_json({"op": "next"})
        assert a.receive_json()["t"] == 11
