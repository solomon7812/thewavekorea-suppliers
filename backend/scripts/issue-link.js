#!/usr/bin/env node
/**
 * 여행사 담당자용 1회성 업로드 링크 발급 CLI.
 * 사용법: node scripts/issue-link.js --agency="여행사명" --group="그룹명" --groupNo=1 --sailing=2026-05-22
 */
import { issueUploadToken } from '../src/services/uploadToken.js';

function parseArgs() {
  const args = {};
  for (const raw of process.argv.slice(2)) {
    const m = raw.match(/^--([a-zA-Z]+)=(.*)$/);
    if (m) args[m[1]] = m[2];
  }
  return args;
}

const args = parseArgs();
if (!args.agency) {
  console.error('사용법: node scripts/issue-link.js --agency="여행사명" --group="그룹명" --groupNo=1 --sailing=2026-05-22');
  process.exit(1);
}

const token = issueUploadToken({
  agencyName: args.agency,
  groupName: args.group || '',
  groupNo: args.groupNo ? Number(args.groupNo) : undefined,
  sailingDate: args.sailing || '',
});

const baseUrl = process.env.FRONTEND_BASE_URL || 'https://suppliers.thewavekorea.com/passport-capture/';
console.log(`${baseUrl}?token=${token}`);
