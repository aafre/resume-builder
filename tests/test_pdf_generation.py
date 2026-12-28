"""Samples, template mapping and the /api/generate endpoint."""
import pytest
import tempfile
import shutil
import os
import sys
from pathlib import Path

# Add parent directory to path
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

# Import after path setup
import app


# =============================================================================
# Fixtures
# =============================================================================

@pytest.fixture
def temp_output_dir():
    """Create a temporary directory for PDF output."""
    temp_dir = tempfile.mkdtemp()
    yield Path(temp_dir)
    shutil.rmtree(temp_dir, ignore_errors=True)


@pytest.fixture
def sample_yaml_files():
    """Get all sample YAML files from the samples directory."""
    samples_dir = Path(__file__).parent.parent / "samples"
    yaml_files = list(samples_dir.glob("**/*.yml"))
    # Filter out meta.yml and test files
    yaml_files = [f for f in yaml_files if f.name not in ("meta.yml",)]
    return yaml_files


@pytest.fixture
def flask_test_client():
    """Create a Flask test client."""
    app.app.config['TESTING'] = True
    with app.app.test_client() as client:
        yield client


# =============================================================================
# Sample YAML Integration Tests
# =============================================================================

class TestSampleYamlPdfGeneration:
    """Integration tests using sample YAML files."""

    def test_all_sample_yaml_files_are_valid(self, sample_yaml_files):
        """Verify all sample YAML files can be parsed and used for PDF generation."""
        import yaml

        for yaml_file in sample_yaml_files:
            # Skip test files that may have intentional issues
            if "test_" in yaml_file.name:
                continue

            # Verify YAML is valid
            with open(yaml_file, 'r') as f:
                try:
                    data = yaml.safe_load(f)
                    assert data is not None, f"Empty YAML file: {yaml_file}"
                    assert "contact_info" in data or "sections" in data, \
                        f"Missing required keys in {yaml_file}"
                except yaml.YAMLError as e:
                    pytest.fail(f"Invalid YAML in {yaml_file}: {e}")


class TestTemplateMapping:
    """Tests for template ID to directory mapping."""

    def test_template_ids_map_to_valid_directories(self):
        """Verify all template IDs map to directories that exist."""
        templates_dir = Path(__file__).parent.parent / "templates"

        for template_id, expected_dir in app.TEMPLATE_DIR_MAP.items():
            dir_path = templates_dir / expected_dir
            assert dir_path.exists(), \
                f"Template ID '{template_id}' maps to '{expected_dir}' but directory doesn't exist"


# =============================================================================
# Flask Endpoint Tests
# =============================================================================

class TestGenerateEndpoint:
    """Tests for the /api/generate endpoint."""

    def test_generate_endpoint_requires_yaml_file(self, flask_test_client):
        """Verify endpoint returns 400 without YAML file."""
        response = flask_test_client.post(
            '/api/generate',
            data={'template': 'modern', 'session_id': 'test-123'}
        )

        # Should fail without yaml_file
        assert response.status_code == 400

    @pytest.mark.skipif(sys.platform == "win32", reason="Windows can't delete a PDF that send_file still has open")
    def test_generate_endpoint_returns_pdf_content_type(self, flask_test_client):
        """Verify endpoint returns PDF with correct content type."""
        sample_yaml = Path(__file__).parent.parent / "samples" / "modern" / "john_doe_no_icon.yml"
        if not sample_yaml.exists():
            pytest.skip("Sample YAML file not found")

        with open(sample_yaml, 'rb') as f:
            response = flask_test_client.post(
                '/api/generate',
                data={
                    'yaml_file': (f, 'resume.yml'),
                    'template': 'modern',
                    'session_id': '123e4567-e89b-42d3-a456-426614174000'
                },
                content_type='multipart/form-data'
            )

        assert response.status_code == 200
        assert response.content_type == 'application/pdf'
        assert len(response.data) > 1000  # PDF should have reasonable size

    def test_templates_endpoint_returns_json(self, flask_test_client):
        """Verify /api/templates returns JSON with templates list."""
        response = flask_test_client.get('/api/templates')

        assert response.status_code == 200
        assert response.content_type == 'application/json'

        data = response.get_json()
        # API returns {success: true, templates: [...]}
        assert data.get("success") is True
        assert "templates" in data
        assert isinstance(data["templates"], list)
        assert len(data["templates"]) > 0
