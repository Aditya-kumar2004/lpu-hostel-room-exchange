#!/usr/bin/env bash
set -o errexit

pip install -r requirements.txt
python Project/manage.py collectstatic --noinput
python Project/manage.py migrate --noinput
