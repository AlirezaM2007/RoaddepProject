# Roaddep Django backend (parallel implementation)

This directory is an independent Django/DRF implementation intended to replace the C++ HTTP server while keeping the existing React API paths.

## Run locally
```bash
cd django_backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python manage.py makemigrations api
python manage.py migrate
python manage.py createsuperuser
python manage.py runserver 0.0.0.0:8080
```

Set `DJANGO_SECRET_KEY`, `DJANGO_ALLOWED_HOSTS`, and `ROADDEP_DB` in production. Do not use the development secret or SQLite for a multi-user production deployment; use PostgreSQL, HTTPS, a persistent media volume and backups.

## Important compatibility notes
- API routes mirror the C++ server paths and use the same Bearer token convention.
- Roles are HOST, APPROVER and SUPERVISOR. HOST manages people and contracts; APPROVER reviews reports assigned to them; supervisors submit and see their own reports.
- Attachments accept up to 20 files, 50 MB each, 200 MB total; allowed extensions match the C++ implementation.
- Activity types are supplied using `ROADDEP_ACTIVITY_TYPES` in Django settings. Configure the actual list from the existing `config.json` before switching the frontend.
- The original C++ backend has more detailed validation and Excel export columns, plus legacy JSON import/storage behavior. This is a parallel first implementation, not yet a verified byte-for-byte behavioral clone. Run the regression checklist before production cutover.
- Existing C++ `users.json`, `contracts.json`, `reports.json` are not automatically imported. Write and test a migration before switching production data.
