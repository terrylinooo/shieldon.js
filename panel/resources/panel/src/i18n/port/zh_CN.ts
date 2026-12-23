/*
 * This port's words over the copied messages (PANEL.md, "Intended
 * differences"): the System page and the hints it shows speak of Node.js,
 * the app's options and this port, not of PHP, Laravel, .env or artisan.
 */
import type { PortMessages } from './types';

export default {
  'system.intro': '这套网站如何配置、运行是否正常，不用自己翻环境变量或配置就能看到。本页只读：不会改动任何设置。',
  'system.healthIntro': '检查各个存储、设置和边缘防火墙，每次加载本页都会执行，不会访问网络。',
  'system.healthNetworkIntro': '检查各个存储、设置和边缘防火墙：已向每个边缘防火墙请求了它的列表。',
  'system.envVar': '环境变量：',
  'system.storageIntro': '短期计数保存在计数存储中；规则、防火墙日志和设置保存在数据库中，没有数据库时保存在这个进程的内存中。清空计数存储只会让计数重新开始：不会解除任何封禁。',
  'system.storage.settings.what': '在“设置”页改过的内容，覆盖应用给出的静态设置。',
  'system.storage.hint.single_server': '只运行一个进程的单台服务器没有问题。有多个进程或位于负载均衡器后面时，各自分别计数，分散到各服务器的请求就能绕过限制：请改用数据库服务器或共享缓存。',
  'system.storage.custom': '应用自己提供、替代 Shieldon 默认的存储：',
  'mcp.notInstalledHint': '此移植版本还没有 MCP 服务器。',
  'logo.configured': '在应用的后台选项中设置',
  'edge.unreadable': '无法读取同步状态。请运行“npx shieldon migrate”。',
  'secret.hintConfig': '来自应用提供的静态设置，没有存在这里。在这里输入的新值会加密保存，之后不再显示。',
  'system.storage.hint.uncached': '每个请求都会读取保存的设置，没有缓存副本：可以运行，代价是每个请求多读取一次。',
  'system.row.node': 'Node.js',
  'system.state.rest_api.not_installed': '此移植版本暂不提供',
  'system.state.mcp.not_installed': '此移植版本暂不提供',
  'components.how.config': '应用的检查流程决定顺序和开关；在这里保存的内容会逐一覆盖它，点“回到配置文件”即可清除。更改从下一个请求开始生效；有错误的顺序会被拒绝。',
  'components.fromConfig': '在这里保存顺序之前，使用的是应用的检查流程中的顺序。',
  'components.resetConfirm': '要清除在这里保存的顺序和开关吗？从下一个请求起改由应用的检查流程决定。',
  'components.resetDone': '检查流程已回到应用的设置，从下一个请求起生效。',
  'probes.intro': '分组和其中的模式随 Shieldon 提供；应用的静态设置可以整份替换（probes.catalogue），或另外添加（probes.extra）。要关闭分组、添加自己的模式和例外，请在上面的选项中设置；之后版本新增的分组默认开启。网站自己的路由优先于模式，但单页应用或接住所有路径的路由会响应每个路径：它真正提供的路径请列为例外。',
  'blocklist.keepBanNote': '之后 never_block 会把当前生效的整份清单存进数据库，所以日后改应用的静态设置，要到边缘防火墙页点「使用配置文件的值」才会生效。',
  'ranges.manualList': '{edge} 每周都在新的网址发布清单：请在下方编辑。',
} satisfies PortMessages;
