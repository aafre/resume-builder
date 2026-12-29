"""Bots get the prerendered page; browsers get the app shell."""

import pytest

PROD = "https://easyfreeresume.com"  # other hosts are always noindex, nofollow
BROWSER = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36"
)


@pytest.fixture
def client(flask_test_client, tmp_path, monkeypatch):
    client, _, flask_app = flask_test_client
    page = tmp_path / "prerendered" / "about"
    page.mkdir(parents=True)
    (page / "index.html").write_text("prerendered")
    noindexed = tmp_path / "prerendered" / "examples" / "receptionist"
    noindexed.mkdir(parents=True)
    (noindexed / "index.html").write_text("prerendered")
    (tmp_path / "index.html").write_text("shell")
    monkeypatch.setattr(flask_app.app, "static_folder", str(tmp_path))
    monkeypatch.setattr(flask_app, "PRERENDER_DIR", str(tmp_path / "prerendered"))
    return client


@pytest.mark.parametrize("bot", [
    "GoogleOther", "Google-InspectionTool", "BingPreview", "msnbot", "adidxbot",
    "DuckAssistBot", "Bravebot", "MistralAI-User", "meta-externalagent",
    "Discordbot", "redditbot", "Pinterestbot",
])
def test_bot_gets_prerendered_page(client, bot):
    ua = {"User-Agent": f"Mozilla/5.0 (compatible; {bot}/1.0)"}
    assert client.get("/about", headers=ua, base_url=PROD).get_data(as_text=True) == "prerendered"
    noindexed = client.get("/examples/receptionist", headers=ua, base_url=PROD)
    assert noindexed.headers["X-Robots-Tag"] == "noindex, follow"


def test_browser_gets_app_shell(client):
    resp = client.get("/about", headers={"User-Agent": BROWSER}, base_url=PROD)
    assert resp.get_data(as_text=True) == "shell"
