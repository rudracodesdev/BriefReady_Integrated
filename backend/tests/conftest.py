from __future__ import annotations

import os
from typing import Generator

import pytest
from fastapi.testclient import TestClient

from app.core.config import Settings, get_settings
from app.db.init_db import init_db
from app.db.session import configure_database, get_engine
from app.main import create_app


@pytest.fixture()
def client(tmp_path) -> Generator[TestClient, None, None]:
    test_db_url = os.environ.get("TEST_DATABASE_URL", f"sqlite:///{(tmp_path / 'briefready_test.db').as_posix()}")
    configure_database(test_db_url)
    init_db(get_engine())

    test_settings = Settings(
        app_env="test",
        database_url="mysql+pymysql://dummy_user:dummy_password@127.0.0.1:3306/dummy_database",
        gemini_api_key="DUMMY_GEMINI_API_KEY_REPLACE_ME",
        auto_create_tables=False,
        rate_limit_enabled=False,
        api_access_token="",
    )

    app = create_app(settings_override=test_settings)
    app.dependency_overrides[get_settings] = lambda: test_settings

    with TestClient(app) as tc:
        yield tc

    get_engine().dispose()
