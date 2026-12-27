from fastapi.testclient import TestClient

from app.main import app


def test_health_returns_ok() -> None:
    client = TestClient(app)
    response = client.get("/health")

    assert response.status_code == 200
    assert response.json() == {
        "status": "ok",
        "service": "aeromind-api",
        "version": "0.1.0",
    }


def test_cors_allows_configured_vite_origin() -> None:
    client = TestClient(app)
    response = client.get("/health", headers={"Origin": "http://localhost:5173"})

    assert response.status_code == 200
    assert response.headers.get("access-control-allow-origin") == "http://localhost:5173"


def test_cors_does_not_allow_untrusted_origin() -> None:
    client = TestClient(app)
    response = client.get("/health", headers={"Origin": "https://evil.example.com"})

    assert response.status_code == 200
    assert "access-control-allow-origin" not in response.headers


def test_database_health_reports_unavailable_database(monkeypatch) -> None:
    def missing_database_url():
        raise RuntimeError("DATABASE_URL is not configured")

    monkeypatch.setattr("app.main.get_engine", missing_database_url)
    response = TestClient(app).get("/health/db")

    assert response.status_code == 503
    assert response.json()["error"] == {
        "code": "service_unavailable",
        "message": "Database unavailable; see server logs for the connection error",
        "details": None,
    }
