"""
Tests for helper functions in app.py.

Tests cover:
1. normalize_sections() - Section type normalization
2. extract_icons_from_yaml() - Icon reference extraction
3. calculate_columns() - Dynamic column calculation

Run tests:
    pytest tests/test_helpers.py -v
"""
import pytest
from unittest.mock import MagicMock, patch
import sys
import os

# Add parent directory to path
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))


class TestNormalizeSections:
    """Tests for normalize_sections helper function."""

    def test_normalize_adds_type_to_experience_section(self, flask_test_client):
        """Verify sections named 'Experience' get type='experience'."""
        client, mock_sb, flask_app = flask_test_client

        data = {
            'sections': [
                {'name': 'Experience', 'content': []}
            ]
        }

        result = flask_app.normalize_sections(data)

        assert result['sections'][0]['type'] == 'experience'

    def test_normalize_adds_type_to_education_section(self, flask_test_client):
        """Verify sections named 'Education' get type='education'."""
        client, mock_sb, flask_app = flask_test_client

        data = {
            'sections': [
                {'name': 'Education', 'content': []}
            ]
        }

        result = flask_app.normalize_sections(data)

        assert result['sections'][0]['type'] == 'education'

    def test_normalize_preserves_existing_type(self, flask_test_client):
        """Verify existing type attribute is not overwritten."""
        client, mock_sb, flask_app = flask_test_client

        data = {
            'sections': [
                {'name': 'Experience', 'type': 'custom', 'content': []}
            ]
        }

        result = flask_app.normalize_sections(data)

        assert result['sections'][0]['type'] == 'custom'

    def test_normalize_case_insensitive(self, flask_test_client):
        """Verify normalization is case-insensitive."""
        client, mock_sb, flask_app = flask_test_client

        data = {
            'sections': [
                {'name': 'EXPERIENCE', 'content': []},
                {'name': 'education', 'content': []}
            ]
        }

        result = flask_app.normalize_sections(data)

        assert result['sections'][0]['type'] == 'experience'
        assert result['sections'][1]['type'] == 'education'

    def test_normalize_ignores_other_sections(self, flask_test_client):
        """Verify other section names don't get type added."""
        client, mock_sb, flask_app = flask_test_client

        data = {
            'sections': [
                {'name': 'Skills', 'content': []},
                {'name': 'Summary', 'content': []}
            ]
        }

        result = flask_app.normalize_sections(data)

        assert 'type' not in result['sections'][0] or result['sections'][0].get('type') is None
        assert 'type' not in result['sections'][1] or result['sections'][1].get('type') is None

    def test_normalize_handles_missing_sections(self, flask_test_client):
        """Verify data without sections key is handled."""
        client, mock_sb, flask_app = flask_test_client

        data = {'contact_info': {'name': 'John'}}

        result = flask_app.normalize_sections(data)

        assert 'sections' not in result


class TestExtractIconsFromYaml:
    """Tests for extract_icons_from_yaml helper function."""

    def test_extract_icons_finds_all_references(self, flask_test_client):
        """Verify all icon references are extracted."""
        client, mock_sb, flask_app = flask_test_client

        data = {
            'sections': [
                {
                    'content': [
                        {'icon': 'icon1.png'},
                        {'icon': 'icon2.png'}
                    ]
                }
            ]
        }

        icons = flask_app.extract_icons_from_yaml(data)

        assert icons == {'icon1.png', 'icon2.png'}

    def test_extract_icons_handles_nested_data(self, flask_test_client):
        """Verify deeply nested icons are found."""
        client, mock_sb, flask_app = flask_test_client

        data = {
            'level1': {
                'level2': {
                    'level3': {'icon': 'deep.png'}
                }
            }
        }

        icons = flask_app.extract_icons_from_yaml(data)

        assert 'deep.png' in icons

    def test_extract_icons_strips_path_prefix(self, flask_test_client):
        """Verify /icons/ prefix is stripped."""
        client, mock_sb, flask_app = flask_test_client

        data = {'sections': [{'content': [{'icon': '/icons/prefixed.png'}]}]}

        icons = flask_app.extract_icons_from_yaml(data)

        assert 'prefixed.png' in icons
        assert '/icons/prefixed.png' not in icons

    def test_extract_icons_returns_unique_set(self, flask_test_client):
        """Verify duplicate icon references result in unique set."""
        client, mock_sb, flask_app = flask_test_client

        data = {
            'sections': [
                {'content': [{'icon': 'same.png'}, {'icon': 'same.png'}]}
            ]
        }

        icons = flask_app.extract_icons_from_yaml(data)

        assert icons == {'same.png'}
        assert len(icons) == 1


class TestCalculateColumns:
    """Tests for calculate_columns helper function."""

    def test_calculate_columns_single_item(self, flask_test_client):
        """Verify single item returns 1 column."""
        client, mock_sb, flask_app = flask_test_client

        result = flask_app.calculate_columns(1)

        assert result == 1

    def test_calculate_columns_few_items(self, flask_test_client):
        """Verify few items returns appropriate columns."""
        client, mock_sb, flask_app = flask_test_client

        # 2 items with min 2 per column = 1 column
        result = flask_app.calculate_columns(2, max_columns=4, min_items_per_column=2)
        assert result == 1

    def test_calculate_columns_many_items(self, flask_test_client):
        """Verify many items uses multiple columns."""
        client, mock_sb, flask_app = flask_test_client

        # 10 items with min 2 per column, max 4 columns
        result = flask_app.calculate_columns(10, max_columns=4, min_items_per_column=2)

        assert result >= 2
        assert result <= 4

    def test_calculate_columns_respects_max(self, flask_test_client):
        """Verify max_columns is respected."""
        client, mock_sb, flask_app = flask_test_client

        # 100 items, max 4 columns
        result = flask_app.calculate_columns(100, max_columns=4, min_items_per_column=2)

        assert result == 4

    def test_calculate_columns_invalid_max_raises(self, flask_test_client):
        """Verify invalid max_columns raises ValueError."""
        client, mock_sb, flask_app = flask_test_client

        with pytest.raises(ValueError):
            flask_app.calculate_columns(10, max_columns=0)


class TestGetSocialMediaHandle:
    """Tests for get_social_media_handle helper function."""

    def test_linkedin_handle_extraction(self, flask_test_client):
        """Verify LinkedIn handle is extracted from URL."""
        client, mock_sb, flask_app = flask_test_client

        result = flask_app.get_social_media_handle(
            'https://linkedin.com/in/john-doe',
            'linkedin'
        )

        assert result == 'john-doe'

    def test_github_handle_extraction(self, flask_test_client):
        """Verify GitHub handle is extracted from URL."""
        client, mock_sb, flask_app = flask_test_client

        result = flask_app.get_social_media_handle(
            'https://github.com/johndoe',
            'github'
        )

        assert result == 'johndoe'

    def test_twitter_handle_extraction(self, flask_test_client):
        """Verify Twitter handle is extracted with @ prefix."""
        client, mock_sb, flask_app = flask_test_client

        result = flask_app.get_social_media_handle(
            'https://twitter.com/johndoe',
            'twitter'
        )

        assert result == '@johndoe'

    def test_stackoverflow_handle_extraction(self, flask_test_client):
        """Verify StackOverflow username is extracted."""
        client, mock_sb, flask_app = flask_test_client

        result = flask_app.get_social_media_handle(
            'https://stackoverflow.com/users/12345/john-doe',
            'stackoverflow'
        )

        assert result == 'john-doe'

    def test_medium_handle_extraction(self, flask_test_client):
        """Verify Medium handle is extracted with @ prefix."""
        client, mock_sb, flask_app = flask_test_client

        result = flask_app.get_social_media_handle(
            'https://medium.com/@johndoe',
            'medium'
        )

        assert '@johndoe' in result

    def test_empty_url_returns_empty(self, flask_test_client):
        """Verify empty URL returns empty string."""
        client, mock_sb, flask_app = flask_test_client

        result = flask_app.get_social_media_handle('', 'linkedin')

        assert result == ''


class TestHealthEndpoint:
    """Tests for the /health liveness check used by docker-compose and CI smoke tests."""

    def test_health_returns_200_ok(self, flask_test_client):
        client, mock_sb, flask_app = flask_test_client

        response = client.get('/health')

        assert response.status_code == 200
        assert response.get_json() == {'status': 'ok'}
