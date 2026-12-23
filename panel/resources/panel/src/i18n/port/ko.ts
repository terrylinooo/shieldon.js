/*
 * This port's words over the copied messages (PANEL.md, "Intended
 * differences"): the System page and the hints it shows speak of Node.js,
 * the app's options and this port, not of PHP, Laravel, .env or artisan.
 */
import type { PortMessages } from './types';

export default {
  'system.intro': '이 설치가 어떻게 설정되어 있고 정상인지, 환경 변수나 설정을 직접 읽지 않고도 확인할 수 있습니다. 읽기 전용: 이 페이지에서는 어떤 설정도 바뀌지 않습니다.',
  'system.healthIntro': '저장소, 설정, 엣지 방화벽을 점검합니다. 이 페이지를 열 때마다 네트워크 호출 없이 실행됩니다.',
  'system.healthNetworkIntro': '저장소, 설정, 엣지 방화벽을 점검했습니다. 각 엣지 방화벽에 목록을 요청했습니다.',
  'system.envVar': '환경 변수:',
  'system.storageIntro': '짧게 유지되는 카운터는 카운터 저장소에, 규칙·방화벽 로그·설정은 데이터베이스에(데이터베이스가 없으면 이 프로세스의 메모리에) 보관됩니다. 카운터 저장소를 비우면 카운터가 다시 시작될 뿐 차단은 풀리지 않습니다.',
  'system.storage.settings.what': '설정 페이지에서 바꾼 내용으로, 앱이 주는 정적 설정보다 우선합니다.',
  'system.storage.hint.single_server': '프로세스 하나로 도는 단일 서버라면 괜찮습니다. 프로세스가 여럿이거나 로드 밸런서 뒤에 있으면 각자 따로 세기 때문에, 여러 서버로 나뉜 요청이 제한을 피해 갑니다. 데이터베이스 서버나 공유 캐시를 사용하세요.',
  'system.storage.custom': 'Shieldon 대신 앱이 직접 넘긴 저장소:',
  'mcp.notInstalledHint': '이 포트에는 아직 MCP 서버가 없습니다.',
  'logo.configured': '앱의 패널 옵션에서 설정',
  'edge.unreadable': '동기화 상태를 읽을 수 없습니다. "npx shieldon migrate"를 실행하세요.',
  'secret.hintConfig': '여기에 저장된 값이 아니라 앱이 전달한 정적 설정에서 가져온 값입니다. 여기에서 입력한 값은 암호화되어 저장되며 다시 표시되지 않습니다.',
  'edgePage.proxyNone': '없음: 방화벽에 전달한 신뢰할 수 있는 프록시가 클라이언트 IP를 결정합니다.',
  'system.storage.hint.uncached': '모든 요청이 캐시된 사본 없이 저장된 설정을 읽습니다. 작동은 하지만 요청마다 읽기가 한 번씩 실행됩니다.',
  'system.row.node': 'Node.js',
  'system.state.rest_api.not_installed': '이 포트에서는 아직 제공되지 않음',
  'system.state.mcp.not_installed': '이 포트에서는 아직 제공되지 않음',
} satisfies PortMessages;
