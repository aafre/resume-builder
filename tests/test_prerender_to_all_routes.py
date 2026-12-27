import re
from pathlib import Path

import pytest


def test_prerender_to_all_allowlist_serves_non_bot_users(flask_test_client, monkeypatch, tmp_path):
    client, _, flask_app = flask_test_client

    static_dir = tmp_path / "static"
    prerender_dir = static_dir / "prerendered"
    allowlisted_route = "free-resume-builder-no-sign-up"

    static_dir.mkdir()
    (static_dir / "index.html").write_text(
        '<html><body><div id="root">SPA shell</div></body></html>',
        encoding="utf-8",
    )

    allowlisted_dir = prerender_dir / allowlisted_route
    allowlisted_dir.mkdir(parents=True)
    (allowlisted_dir / "index.html").write_text(
        (
            "<html><body>"
            '<main data-prerendered="true">'
            "<h1>Free Resume Builder No Sign Up</h1>"
            "</main>"
            "</body></html>"
        ),
        encoding="utf-8",
    )

    bot_only_dir = prerender_dir / "cv-templates"
    bot_only_dir.mkdir(parents=True)
    (bot_only_dir / "index.html").write_text(
        '<html><body><main data-prerendered="true">CV templates</main></body></html>',
        encoding="utf-8",
    )

    monkeypatch.setattr(flask_app.app, "static_folder", str(static_dir))
    monkeypatch.setattr(flask_app, "PRERENDER_DIR", str(prerender_dir))

    non_bot_headers = {"User-Agent": "Mozilla/5.0 PonytailTest"}

    allowlisted_response = client.get(f"/{allowlisted_route}", headers=non_bot_headers)
    assert allowlisted_response.status_code == 200
    assert b'data-prerendered="true"' in allowlisted_response.data

    trailing_slash_response = client.get(
        f"/{allowlisted_route}/",
        headers=non_bot_headers,
        follow_redirects=True,
    )
    assert trailing_slash_response.status_code == 200
    assert b'data-prerendered="true"' in trailing_slash_response.data

    shell_response = client.get("/cv-templates", headers=non_bot_headers)
    assert shell_response.status_code == 200
    assert b"data-prerendered" not in shell_response.data


@pytest.mark.parametrize(
    "agent", ["ChatGPT-User/1.0", "Claude-User/1.0", "Claude-SearchBot/1.0", "Perplexity-User/1.0", "GoogleAgent-URLContext"]
)
def test_ai_assistants_get_the_prerendered_page(flask_test_client, monkeypatch, tmp_path, agent):
    client, _, flask_app = flask_test_client
    (tmp_path / "index.html").write_text("SPA shell", encoding="utf-8")
    page = tmp_path / "prerendered" / "templates" / "index.html"
    page.parent.mkdir(parents=True)
    page.write_text("<title>Real templates title</title>", encoding="utf-8")
    monkeypatch.setattr(flask_app.app, "static_folder", str(tmp_path))
    monkeypatch.setattr(flask_app, "PRERENDER_DIR", str(tmp_path / "prerendered"))

    response = client.get("/templates", headers={"User-Agent": f"Mozilla/5.0 (compatible; {agent})"})

    assert b"Real templates title" in response.data


def test_hashed_assets_are_immutable_but_html_is_not(flask_test_client, monkeypatch, tmp_path):
    client, _, flask_app = flask_test_client
    (tmp_path / "assets").mkdir()
    (tmp_path / "assets" / "index-abc123.js").write_text("1", encoding="utf-8")
    (tmp_path / "index.html").write_text("SPA shell", encoding="utf-8")
    monkeypatch.setattr(flask_app.app, "static_folder", str(tmp_path))

    assert "immutable" in client.get("/assets/index-abc123.js").headers["Cache-Control"]
    assert "immutable" not in client.get("/contact").headers.get("Cache-Control", "")
    assert client.get("/assets/index-gone999.js").status_code == 404


def test_frontend_lists_match_the_allowlist(flask_test_client):
    """main.tsx preloads these routes and the prerender build checks them."""
    _, _, flask_app = flask_test_client
    ui = Path(__file__).parent.parent / "resume-builder-ui"
    expected = {f"/{route}" for route in flask_app.PRERENDER_TO_ALL_ROUTES}

    app = (ui / "src/App.tsx").read_text(encoding="utf-8")
    preloaded = re.search(r"const PRERENDERED_ROUTES[^{]*\{[^}]*\}> = \{(.*?)\n\};", app, re.S).group(1)
    assert set(re.findall(r'"(/[^"]+)"', preloaded)) == expected

    script = (ui / "scripts/prerender.ts").read_text(encoding="utf-8")
    checked = re.search(r"for \(const route of \[([^\]]*)\]\)", script).group(1)
    assert set(re.findall(r"'(/[^']*)'", checked)) == expected | {"/"}
