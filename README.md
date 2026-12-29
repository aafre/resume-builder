<div align="center">

[![Tests](https://github.com/aafre/resume-builder/actions/workflows/test.yml/badge.svg)](https://github.com/aafre/resume-builder/actions/workflows/test.yml)
[![Build](https://github.com/aafre/resume-builder/actions/workflows/build.yml/badge.svg)](https://github.com/aafre/resume-builder/actions/workflows/build.yml)
[![License](https://img.shields.io/github/license/aafre/resume-builder.svg)](LICENSE)

# EasyFreeResume

**Create professional, ATS-friendly resumes in minutes.**
No sign-up. No watermark. 100% free.

[Live Demo](https://easyfreeresume.com) | [Run it locally](#run-it-locally) | [Templates](#templates)

<table>
<tr>
<td><img src="docs/templates/alex_rivera.png" width="200" alt="Professional Template"/></td>
<td><img src="docs/templates/jane_doe.png" width="200" alt="Elegant Template"/></td>
</tr>
<tr>
<td><img src="docs/templates/modern-no-icons.png" width="200" alt="Minimalist Template"/></td>
<td><img src="docs/templates/modern-with-icons.png" width="200" alt="Modern Template"/></td>
</tr>
</table>

</div>

---

## What it does

- **Visual editor**: Fill in a form instead of editing code. Your resume saves as you type.
- **Four templates**: Each uses one column, standard headings, and text that Applicant Tracking Systems can read.
- **PDF and Word export**: Downloads have no watermark and need no account.
- **Your own backup**: Save your resume as a YAML file, and load it again later.
- **AI tools**: Import a PDF or Word resume, review it, or tailor it to a job.

### Privacy

- **Guest resumes**: The server saves them under an anonymous ID. You don't give a name or email address to start.
- **AI tools**: Importing a resume and using the AI tools send resume text to OpenAI.
- **Analytics and ads**: The hosted site uses PostHog for analytics and Google AdSense for ads. Neither receives your resume content.

The [Privacy Policy](https://easyfreeresume.com/privacy-policy) lists everything that the hosted site collects.

## Run it locally

You need:

- [Node.js](https://nodejs.org) 20 or later
- [Docker](https://docs.docker.com/get-docker/), which runs both the backend and Supabase
- The [Supabase CLI](https://supabase.com/docs/guides/cli)

1. Clone the repo.

	```bash
	git clone https://github.com/aafre/resume-builder.git
	cd resume-builder
	```

2. Start Supabase. This command also creates the database tables. The first run downloads the Docker images.

	```bash
	supabase start
	```

3. Print your local keys. You need the publishable key and the secret key.

	```bash
	supabase status
	```

4. Create `.env` in the repo root for the backend.

	```bash
	SUPABASE_URL=http://host.docker.internal:54321
	SUPABASE_SECRET_KEY=<your secret key>
	```

5. Create `resume-builder-ui/.env.local` for the frontend.

	```bash
	VITE_SUPABASE_URL=http://localhost:54321
	VITE_SUPABASE_PUBLISHABLE_KEY=<your publishable key>
	```

6. Build and start the backend.

	```bash
	docker build -t resume-api -f Dockerfile.dev.api .
	docker run --rm -p 5000:5000 --env-file .env --add-host=host.docker.internal:host-gateway resume-api
	```

7. In a second terminal, start the frontend.

	```bash
	cd resume-builder-ui
	npm install
	npm run dev
	```

8. Open <http://localhost:5173/templates> and pick a template. The editor opens with your new resume.

The AI tools don't work in this setup. They run as Supabase edge functions and need an OpenAI API key.

## Run the tests

Run the frontend tests from `resume-builder-ui/`:

```bash
npx vitest run
```

Run the backend tests from the repo root. CI uses Python 3.13 and installs `wkhtmltopdf` first.

```bash
pip install -r requirements.txt
python -m pytest tests/
```

## Templates

| Template | ID | Sample data |
|---|---|---|
| Professional | `classic-alex-rivera` | `samples/classic/alex_rivera_data.yml` |
| Elegant | `classic-jane-doe` | `samples/classic/jane_doe.yml` |
| Minimalist | `modern-no-icons` | `samples/modern/john_doe_no_icon.yml` |
| Modern | `modern-with-icons` | `samples/modern/john_doe.yml` |

To suggest a design, [open an issue](https://github.com/aafre/resume-builder/issues).

## Generate a PDF from YAML

You can skip the editor and write your resume as YAML. Each section has a name, a type, and content:

```yaml
- name: Skills
  type: dynamic-column-list
  content:
    - Python
    - Data Analysis
    - Team Management
```

| Section type | Content |
|---|---|
| `text` | One paragraph |
| `bulleted-list` | Bullet points |
| `inline-list` | A comma-separated list on one line |
| `icon-list` | List items with optional icons |
| `dynamic-column-list` | A list that splits into columns |
| `experience` | Jobs with company, title, dates, and description |
| `education` | Qualifications with degree, school, and year |

This command uses the image from step 6 and writes `output/resume.pdf`. It covers the two `modern` templates only.

```bash
docker run --rm -v "$(pwd)/output:/app/output" resume-api \
	python resume_generator.py --template modern --input samples/modern/john_doe.yml --output output/resume.pdf
```

## How it's built

- **Frontend**: React 18, TypeScript, Vite, and Tailwind CSS
- **Backend**: Flask
- **PDFs**: Typst for Professional and Elegant, `wkhtmltopdf` for Minimalist and Modern
- **Word files**: `python-docx`
- **Database, sign-in, and file storage**: Supabase
- **AI tools**: Supabase edge functions that call OpenAI

## Contributing

Bug reports and pull requests are welcome. For a large change, [open an issue](https://github.com/aafre/resume-builder/issues) first so we can agree on the approach.

## License

[Apache License 2.0](LICENSE)
