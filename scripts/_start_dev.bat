@echo off
cd /d "%~dp0.."
if not exist .verification mkdir .verification
python main.py --dev > .verification\dev-server.log 2> .verification\dev-server.err
