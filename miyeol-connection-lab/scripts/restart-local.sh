#!/usr/bin/env bash
# 로컬 테스트용: 기존 서버 종료 후 프로덕션 빌드로 재시작
pkill -f "next-server" 2>/dev/null; pkill -f "next start" 2>/dev/null; sleep 1
cd "$(dirname "$0")/.." && nohup npx next start -p 3100 > "${LOG:-/tmp/mcl-server.log}" 2>&1 &
sleep 4
