def test_json_is_gzipped_when_the_client_accepts_it(client):
    r = client.get("/api/trends/nba", headers={"Accept-Encoding": "gzip"})
    assert r.status_code == 200
    assert r.headers.get("content-encoding") == "gzip"
    assert r.json()["success"] is True


def test_json_is_plain_without_accept_encoding(client):
    r = client.get("/api/trends/nba", headers={"Accept-Encoding": "identity"})
    assert "content-encoding" not in r.headers
