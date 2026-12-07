'use client';
import {
  useState,
  useEffect,
  useRef,
  useCallback,
  Fragment,
} from 'react';
import { marked } from 'marked';
import mammoth from 'mammoth';
import {
  BookOpen,
  Layers3,
  Users,
  ClipboardCheck,
  Settings2,
  Plus,
  ArrowUp,
  Paperclip,
  ArrowUpRight,
  Sparkles,
  ChevronRight,
  FileText,
  CircleHelp,
  LogOut,
  Mail,
  Check,
  Download,
  RefreshCw,
  Send,
  ShieldCheck,
  Copy,
  X,
  LoaderCircle,
  School,
  GraduationCap,
  KeyRound,
  Trash2,
  Link2,
  Inbox,
  Pencil,
  ChevronDown,
  UserCog,
} from 'lucide-react';
import {
  SidebarProvider,
  Sidebar,
  SidebarHeader,
  SidebarContent,
  SidebarFooter,
  SidebarMenu,
  SidebarMenuItem,
  SidebarMenuButton,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarInset,
  SidebarTrigger,
} from '@/components/ui/sidebar';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from '@/components/ui/select';
import {
  Table,
  TableHeader,
  TableBody,
  TableHead,
  TableRow,
  TableCell,
} from '@/components/ui/table';
import { Switch } from '@/components/ui/switch';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { initialCourse } from '@/lib/seed';
import { statusNames } from '@/lib/domain';
import { buildXlsx } from '@/lib/xlsx';
type Any = any;
const fmt = (n: number) =>
  new Date(n).toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
// 隧道重连/服务重启的秒级空窗里，网关会返回 HTML 错误页而非 JSON：
// 统一按网络抖动处理（友好提示 + 7 秒轮询自然恢复），不把解析错误直接抛给用户。
const TRANSIENT_ERR = /连接中断|暂时不可用|自动恢复/;
async function call(path: string, data?: Any) {
  let r: Response;
  try {
    r = await fetch('/api/' + path, {
      method: data === undefined ? 'GET' : 'POST',
      headers:
        data instanceof FormData ? {} : { 'Content-Type': 'application/json' },
      body:
        data === undefined
          ? undefined
          : data instanceof FormData
            ? data
            : JSON.stringify(data),
    });
  } catch {
    throw Error('网络连接中断，正在自动恢复');
  }
  if (!(r.headers.get('content-type') || '').includes('application/json')) {
    throw Error(
      r.status >= 500
        ? '服务暂时不可用（' + r.status + '），正在自动恢复'
        : '服务响应异常，正在自动恢复',
    );
  }
  const v: Any = await r.json();
  if (!r.ok) throw Error(v.error || '请求未完成');
  return v;
}
const navsByRole: Record<string, readonly (readonly [string, string, Any])[]> =
  {
    admin: [
      ['studio', '课程工作台', Sparkles],
      ['courses', '实验与发布', BookOpen],
      ['overview', '课堂总览', School],
      ['feedback', '意见管理', Inbox],
      ['settings', '连接与设置', Settings2],
    ],
    teacher: [
      ['studio', '课程工作台', Sparkles],
      ['classes', '我的课堂', GraduationCap],
      ['courses', '实验内容', BookOpen],
      ['teams', '班级与 Team', Users],
      ['reports', '作业评估', ClipboardCheck],
      ['settings', '课堂设置', Settings2],
    ],
    student: [
      ['courses', '实验内容', BookOpen],
      ['teams', '我的 Team', Users],
      ['reports', '作业评估', ClipboardCheck],
    ],
    guest: [
      ['courses', '实验内容', BookOpen],
      ['teams', '我的 Team', Users],
      ['reports', '作业评估', ClipboardCheck],
    ],
    pending: [
      ['courses', '实验内容', BookOpen],
      ['teams', '我的 Team', Users],
      ['reports', '作业评估', ClipboardCheck],
    ],
  } as const;
const defaultView: Record<string, string> = {
  admin: 'studio',
  teacher: 'classes',
  student: 'courses',
};
const jobKindNames: Record<string, string> = {
  draft: '课程草案分析',
  grade: '实验评分',
  email: '邮件投递',
};
function Status({ value }: { value: string }) {
  return (
    <span
      className={
        'tag ' +
        (['complete', 'published', 'accepted'].includes(value)
          ? 'green'
          : ['failed', 'open'].includes(value)
            ? 'amber'
            : 'blue')
      }
    >
      {statusNames[value] || value}
    </span>
  );
}
function Empty({ title, body, children }: Any) {
  return (
    <div className="empty-state">
      <div className="agent-symbol">
        <Layers3 size={25} />
      </div>
      <h2>{title}</h2>
      <p>{body}</p>
      {children}
    </div>
  );
}
// React 19 的 onChange 对文件选择不可靠（合成事件不派发），改用原生 change 监听。
function NativeFileInput({ inputRef, onPick, accept, visible }: Any) {
  const innerRef = useRef<HTMLInputElement>(null);
  const ref = inputRef || innerRef;
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const handler = () => {
      // FileList 是活的：先复制出来再清空输入框，否则异步上传时读到的是空列表
      const files = el.files ? Array.from(el.files) : [];
      if (files.length) onPick(files);
      el.value = '';
    };
    el.addEventListener('change', handler);
    return () => el.removeEventListener('change', handler);
  });
  return (
    <input
      ref={ref}
      type="file"
      multiple
      accept={accept}
      hidden={!visible}
      aria-label={visible ? '上传作业文件' : undefined}
    />
  );
}
// 快捷选择：输入关键字（姓名/学号/邮箱、实验名）过滤，回车选中第一项；列表展示完整文本，
// 避免 Select 里长标题被截断、学生名单要一个个翻。
function QuickPick({
  q,
  onQuery,
  items,
  value,
  onPick,
  placeholder,
  empty,
  hint,
}: {
  q: string;
  onQuery: (v: string) => void;
  items: Any[];
  value: string;
  onPick: (it: Any) => void;
  placeholder: string;
  empty: string;
  hint?: string;
}) {
  const kw = (q || '').trim().toLowerCase();
  const list = (kw
    ? items.filter((it: Any) =>
        String(it.search || '').toLowerCase().includes(kw),
      )
    : items
  ).slice(0, 60);
  // 默认收起：点到输入框（聚焦）或有输入关键字时才展开候选
  const [open, setOpen] = useState(false);
  const expanded = open || kw.length > 0;
  // 有选中项时，选中项的名称直接显示在输入框里（不再占用下方一行）
  const chosen = items.find((it: Any) => it.id === value) || null;
  const shown = q || (chosen ? chosen.label : '');
  return (
    <div
      className="quick-pick"
      onFocus={() => setOpen(true)}
      // 焦点离开整个选择器就收起（点候选不会失焦：候选用 mousedown 阻止了默认聚焦）
      onBlur={(e) => {
        if (e.currentTarget.contains(e.relatedTarget as Node)) return;
        setOpen(false);
        // 离开时把过滤词收起，输入框回到「显示已选项」的状态（像原生下拉那样）
        if (chosen) onQuery('');
      }}
    >
      <input
        className="quick-search"
        value={shown}
        placeholder={placeholder}
        onChange={(e) => {
          onQuery(e.target.value);
          setOpen(true);
        }}
        onClick={() => setOpen(true)}
        onFocus={(e) => {
          setOpen(true);
          // 聚焦时全选，输入即替换已选项
          e.currentTarget.select();
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            if (list[0]) {
              onPick(list[0]);
              setOpen(false);
            }
          } else if (e.key === 'Escape') {
            setOpen(false);
            if (chosen) onQuery('');
          }
        }}
      />
      {expanded && (
        <div className="quick-list">
          {list.length ? (
            list.map((it: Any) => (
              <button
                type="button"
                key={it.id}
                className={'quick-item' + (it.id === value ? ' chosen' : '')}
                // 阻止默认聚焦，避免点选时输入框失焦导致列表闪退
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  onPick(it);
                  setOpen(false);
                }}
              >
                <span>{it.label}</span>
                {it.hint ? <small>{it.hint}</small> : null}
              </button>
            ))
          ) : (
            <span className="quick-empty">{empty}</span>
          )}
        </div>
      )}
      <small className="muted">
        {expanded
          ? `共 ${items.length} 项${kw ? `，匹配 ${list.length} 项` : ''}`
          : `点击展开${kw ? `（匹配 ${list.length} 项）` : `（共 ${items.length} 项）`}${hint ? '，' + hint : ''}`}
      </small>
    </div>
  );
}
// 小课模型选择：输入框 + 自绘下拉（原生 datalist 弹层在部分环境不可控）
function PiModelPicker({
  models,
  catalog,
  current,
  onApply,
}: {
  models: string[];
  catalog: { provider: string; id: string; name: string }[];
  current: string;
  onApply: (m: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(current);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const h = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node))
        setOpen(false);
    };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, []);
  // 切换生效后输入框跟随显示最新生效的模型
  useEffect(() => {
    setText(current);
  }, [current]);
  const trimmed = text.trim();
  // Pi 配置文件里的模型优先（真实可用），其后是历史使用过的模型与手输项
  const known: { id: string; name: string }[] = [
    ...catalog.map((c) => ({ id: c.id, name: c.name })),
    ...models
      .filter((m) => !catalog.some((c) => c.id === m))
      .map((m) => ({ id: m, name: '' })),
  ];
  if (trimmed && !known.some((k) => k.id === trimmed))
    known.unshift({ id: trimmed, name: '' });
  const list = known.slice(0, 20);
  return (
    <div className="pi-model-set" ref={ref}>
      <div className="pi-model-input">
        <Input
          placeholder="输入或从下拉选择模型名"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
        />
        <button
          type="button"
          aria-label="展开模型列表"
          onClick={() => setOpen(!open)}
        >
          <ChevronDown size={14} />
        </button>
        {open && list.length > 0 && (
          <div className="pi-model-menu">
            {list.map((m) => (
              <button
                type="button"
                key={m.id}
                onClick={() => {
                  onApply(m.id);
                  setOpen(false);
                }}
              >
                {m.id}
                {m.name && m.name !== m.id && (
                  <small className="muted">{m.name}</small>
                )}
                {m.id === current && <span>当前</span>}
              </button>
            ))}
          </div>
        )}
      </div>
      <Button
        size="sm"
        variant="outline"
        disabled={!trimmed}
        onClick={() => {
          onApply(trimmed);
          setOpen(false);
        }}
      >
        应用模型
      </Button>
    </div>
  );
}
// 提交的 Markdown 作业：右侧滑出预览。渲染结果放进 sandbox iframe（无 allow-scripts、
// 独立源），文档里的脚本无法触及父页面；面板内提供下载按钮。
const MD_PREVIEW_CSS =
  "body{font-family:Arial,'Microsoft YaHei',sans-serif;font-size:14px;line-height:1.85;color:#3c4c66;margin:0;padding:26px 30px;max-width:820px}" +
  "h1,h2,h3,h4{color:#273852;line-height:1.4;margin:1.4em 0 .5em}h1{font-size:24px}h2{font-size:20px}h3{font-size:17px}" +
  "p{margin:.6em 0}a{color:#426bd2}code{background:#f2f5fa;border-radius:4px;padding:2px 5px;font-size:13px}" +
  "pre{background:#f7f9fd;border:1px solid #e6ecf6;border-radius:8px;padding:14px;overflow:auto}pre code{background:none;padding:0}" +
  "blockquote{margin:1em 0;padding:2px 16px;border-left:3px solid #c9d6ee;color:#6b7c96;background:#f9fbff}" +
  "table{border-collapse:collapse;margin:1em 0}th,td{border:1px solid #dde5f0;padding:7px 12px;font-size:13px;text-align:left}th{background:#f2f5fa}" +
  "img{max-width:100%}hr{border:none;border-top:1px solid #e6ecf6;margin:1.6em 0}ul,ol{padding-left:24px}li{margin:.3em 0}";

function DocPreviewPanel({
  fileId,
  name,
  onClose,
}: {
  fileId: string;
  name: string;
  onClose: () => void;
}) {
  const [html, setHtml] = useState('');
  const [err, setErr] = useState('');
  useEffect(() => {
    let alive = true;
    setHtml('');
    setErr('');
    const isDocx = /\.docx$/i.test(name);
    (async () => {
      try {
        const resp = await fetch('/api/files/' + fileId);
        if (!resp.ok) throw Error('文件读取失败，请稍后重试');
        if (isDocx) {
          const buf = await resp.arrayBuffer();
          if (!alive) return;
          const cv = await mammoth.convertToHtml({ arrayBuffer: buf });
          if (alive) setHtml(cv.value);
        } else {
          const text = await resp.text();
          if (alive) setHtml(marked.parse(text, { async: false }) as string);
        }
      } catch (e) {
        if (alive) setErr((e as Error).message || '预览转换失败');
      }
    })();
    return () => {
      alive = false;
    };
  }, [fileId, name]);
  const doc =
    '<!doctype html><html><head><meta charset="utf-8"><style>' +
    MD_PREVIEW_CSS +
    '</style></head><body>' +
    html +
    '</body></html>';
  return (
    <Sheet
      open
      onOpenChange={(v) => {
        if (!v) onClose();
      }}
    >
      <SheetContent
        side="right"
        className="data-[side=right]:w-[50vw] data-[side=right]:sm:max-w-[50vw] gap-0 p-0"
      >
        <SheetHeader className="border-b pr-12">
          <SheetTitle className="truncate text-left text-[15px]">
            {name}
          </SheetTitle>
          <div className="button-row">
            <a className="file-link" href={'/api/files/' + fileId} download>
              <Download size={14} />
              下载文件
            </a>
          </div>
        </SheetHeader>
        <div className="min-h-0 flex-1">
          {err ? (
            <div className="feedback error m-4">{err}</div>
          ) : html ? (
            <iframe
              title={name}
              sandbox=""
              srcDoc={doc}
              className="h-full w-full border-0"
            />
          ) : (
            <p className="muted p-4">正在加载预览…</p>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
export default function Workbench() {
  const [s, setS] = useState<Any>({ user: null, courses: [], classes: [] });
  const [loaded, setLoaded] = useState(false);
  const [view, setView] = useState('courses');
  const [selected, setSelected] = useState('');
  const [courseSel, setCourseSel] = useState('');
  const [message, setMessage] = useState('');
  const [attachments, setAttachments] = useState<Any[]>([]);
  // 教师手工补交：代交文件单独存放，避免与学生自助提交的附件混用
  const [makeupFiles, setMakeupFiles] = useState<Any[]>([]);
  // 网页作业：学生填写的网站地址（网页分据此实抓评分）
  const [siteUrl, setSiteUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [modal, setModal] = useState<Any>(null);
  const [form, setForm] = useState<Any>({});
  const [detail, setDetail] = useState<Any>(null);
  const [token, setToken] = useState('');
  const [assistOpen, setAssistOpen] = useState(false);
  const [assistText, setAssistText] = useState('');
  const [assistSending, setAssistSending] = useState(false);
  const [assistLocal, setAssistLocal] = useState<Any[]>([]);
  const assistScrollRef = useRef<HTMLDivElement>(null);
  const uploadRef = useRef<HTMLInputElement>(null);
  const importRef = useRef<HTMLInputElement>(null);
  const makeupRef = useRef<HTMLInputElement>(null);
  const refresh = useCallback(async () => {
    try {
      const r = s.user?.role;
      const courseView =
        r === 'admin' || (r === 'teacher' && (view === 'studio' || view === 'overview'));
      const q = courseView
        ? r === 'admin'
          ? selected
          : courseSel || s.selectedCourse
        : selected;
      const state = await call(
        'state' +
          (q
            ? '?' +
              (courseView ? 'course' : 'class') +
              '=' +
              encodeURIComponent(q)
            : ''),
      );
      setS(state);
      // 网络抖动类错误在下一次成功轮询后自动消失；业务错误保留由用户关闭
      setError((prev: string) => (TRANSIENT_ERR.test(prev) ? '' : prev));
      if (state.user?.role === 'pending')
        setModal((m: Any) => m || { type: 'profile' });
      const ids = navsByRole[state.user?.role || 'guest'].map((n) => n[0]);
      setView((v) => (ids.includes(v) ? v : ids[0]));
      setLoaded(true);
    } catch (e: Any) {
      setError(e.message);
      setLoaded(true);
    }
  }, [selected, courseSel, view, s.user?.role, s.selectedCourse]);
  useEffect(() => {
    refresh();
  }, [refresh]);
  useEffect(() => {
    if (!s.user) return;
    const t = setInterval(refresh, 7000);
    return () => clearInterval(t);
  }, [refresh, s.user?.id]);
  const role: string = s.user?.role || 'guest';
  const admin = role === 'admin';
  const teacher = role === 'teacher';
  const student = role === 'student';
  const navs = navsByRole[role] || navsByRole.guest;
  const [logPage, setLogPage] = useState(1);
  const [logData, setLogData] = useState<Any>({
    items: [],
    total: 0,
    page: 1,
    pageSize: 20,
  });
  useEffect(() => {
    if (!admin || view !== 'settings') return;
    call('job-log?page=' + logPage)
      .then(setLogData)
      .catch(() => {});
    // 依赖 s：跟随 7 秒轮询同步刷新当前页
  }, [admin, view, logPage, s]);
  const managedCourses = (s.courses || []).filter((c: Any) => c.managed);
  const cls = s.classes?.find((c: Any) => c.id === s.selected);
  // 课堂所属课程：来自当前课堂（教师日常教学视角）
  const classCourseOwned: Any = cls
    ? managedCourses.find((c: Any) => c.id === cls.courseId) || null
    : null;
  const classCourse: Any = cls
    ? {
        id: cls.courseId,
        title: cls.courseTitle,
        term: cls.term,
        // revision 必须取真实草案版本：曾经硬编码 undefined，导致"从未发布过"的课程
        // 与 s.release.revision(undefined) 相等，发布按钮对教师永久置灰（issue #2）
        revision: classCourseOwned?.revision,
        publishedId: classCourseOwned?.publishedId ?? null,
        managed: !!classCourseOwned,
      }
    : null;
  // 编排课程：studio/overview 里选中并管理的课程
  const studioCourse: Any = admin
    ? s.courses?.find((c: Any) => c.id === s.selected)
    : teacher
      ? managedCourses.find(
          (c: Any) => c.id === (courseSel || s.selectedCourse),
        )
      : s.course;
  // 课程视图语义：studio/overview 用编排课程，其余用课堂所属课程
  const courseUseStudio =
    admin || (teacher && (view === 'studio' || view === 'overview'));
  const course: Any = courseUseStudio
    ? studioCourse
    : classCourse || studioCourse;
  const chooseCourse = (id: string) =>
    admin ? setSelected(id) : setCourseSel(id);
  // 管理实验内容（发布/编排/素材）只看课程负责人；补交设置课堂老师也可
  const canManageCourse = admin
    ? !!course
    : teacher && !!classCourse && classCourse.managed === true;
  const canManageMakeup = admin || (teacher && !!cls && !!classCourse);
  const canManageCurrent = canManageCourse;
  // 课堂级补交：本课堂优先，否则沿用主课堂（与截止时间继承一致）
  const classMakeup: Any = (s.makeups || [])[0] || null;
  const makeupInherited =
    !!classMakeup && !!cls && classMakeup.classId !== cls.id;
  const makeupList: Any[] = classMakeup ? [classMakeup] : [];
  const makeupOf = (_eid: string) => classMakeup;
  const localInput = (ms: number) =>
    new Date(ms - new Date().getTimezoneOffset() * 60000)
      .toISOString()
      .slice(0, 16);
  const effDeadline = (c: Any) =>
    c
      ? (c.primaryClassId
          ? c.isPrimary
            ? c.deadline
            : c.primaryDeadline
          : c.deadline) || null
      : null;
  const deadlineLabel = (c: Any) => {
    const dl = effDeadline(c);
    const inherited = c?.primaryClassId && !c.isPrimary;
    if (!dl) return inherited ? '主课堂未设置' : '未设置';
    return (
      fmt(dl) +
      (inherited
        ? `（主课堂${c.primaryName ? `「${c.primaryName}」` : ''}统一设置）`
        : '')
    );
  };
  const draft = s.draft || initialCourse;
  // 教师：编排数据只来自 studio* 专用字段；管理员：state 本身就是课程视图，沿用原字段
  const studioDraft = (admin ? s.draft : s.studioDraft) || initialCourse;
  const studioRelease = (admin ? s.release : s.studioRelease) || null;
  const studioPublishedDraft = admin ? s.publishedDraft : s.studioPublishedDraft;
  const studioMessages: Any[] = (admin ? s.messages : s.studioMessages) || [];
  const studioJobs: Any[] = (admin ? s.jobs : s.studioJobs) || [];
  const studioFiles: Any[] = (admin ? s.files : s.studioFiles) || [];
  const studioClasses: Any[] = (admin ? s.courseClasses : s.studioClasses) || [];
  const team = s.teams?.find((t: Any) => t.id === s.myTeam);
  const detailIndividual = detail?.grading === 'individual';
  const expSubs = detail
    ? (s.submissions || []).filter(
        (x: Any) => x.experimentId === detail.id && x.mode !== 'scan',
      )
    : [];
  const formalUsed = expSubs.length;
  const currentNav = navs.find((n) => n[0] === view) || navs[0];
  const [reportExp, setReportExp] = useState('');
  const [bestOnly, setBestOnly] = useState(false);
  const [openSub, setOpenSub] = useState('');
  const [mdPreview, setMdPreview] = useState<{
    fileId: string;
    name: string;
  } | null>(null);
  const reportExps: Any[] = draft.experiments || [];
  // 巡检类实验（grading='repo'）：学生无需提交，由平台每天读 GitHub 提交记录评分
  const repoExps: Any[] = reportExps.filter((e: Any) => e.grading === 'repo');
  // 巡检按小组触发：候选小组 = 本课堂已填仓库的组（含「全部小组」一项）
  const repoTeamPicks: Any[] = [
    { id: '', search: '全部 all', label: '全部已填仓库的小组', hint: '' },
    ...(s.teams || [])
      .filter((t: Any) => (t.repo || '').trim())
      .map((t: Any) => ({
        id: t.id,
        search: `${t.name} ${t.repo}`,
        label: t.name,
        hint: t.repo,
      })),
  ];
  // 手工补交的学生/实验候选项：带全量可搜索文本，长标题在列表里换行显示，不必逐个翻
  const studentPicks: Any[] = (s.students || []).map((st: Any) => {
    const teamName =
      (s.teams || []).find((t: Any) => t.id === st.teamId)?.name || '';
    return {
      id: st.id,
      search: [st.name, st.studentNo, st.email, teamName].join(' '),
      label: `${st.name}（${st.studentNo || '无学号'}）${teamName ? ' · ' + teamName : ' · 未分组'}`,
      hint: st.email || '',
    };
  });
  // 发布前必须清掉的待确认事项：顶层 questions + 每个实验的 questions
  const draftIssues: Any[] = [
    ...((studioDraft.questions || []) as string[]).map((q: string) => ({
      where: '课程',
      q,
    })),
    ...((studioDraft.experiments || []) as Any[]).flatMap((e: Any) =>
      ((e.questions || []) as string[]).map((q: string) => ({
        where: e.title,
        q,
      })),
    ),
  ];
  // 发布弹窗里要展示的实验列表：已发布课看当前发布内容，未发布看课程工作台草案
  const publishExps: Any[] =
    (s.release ? draft.experiments : studioDraft.experiments || draft.experiments) ||
    [];
  const expPicks: Any[] = reportExps
    .filter((e: Any) => e.grading !== 'none')
    .map((e: Any) => ({
      id: e.id,
      search: `${e.title} ${e.id} ${e.week || ''}`,
      label: e.title,
      hint: `${e.grading === 'individual' ? '个人判分' : e.grading === 'repo' ? 'GitHub 巡检' : '小组判分'} · ${e.id}${e.week ? ' · ' + e.week : ''}`,
    }));
  const activeReportExp =
    reportExps.find((e: Any) => e.id === reportExp)?.id ||
    reportExps.find((e: Any) =>
      (s.submissions || []).some((x: Any) => x.experimentId === e.id),
    )?.id ||
    reportExps[0]?.id ||
    '';
  const expReportSubs = (s.submissions || []).filter(
    (x: Any) => x.experimentId === activeReportExp,
  );
  const activeExpDetail = reportExps.find((e: Any) => e.id === activeReportExp);
  const expIndividual = activeExpDetail?.grading === 'individual';
  const expUnits: Any[] = [];
  if (expIndividual) {
    // 个人判分实验：提交默认归给 studentId 本人；但也会出现团队提交
    // （studentId 空、只有 teamId），此时按 members[].id 归到每个成员行。
    const ownerIds = (x: Any): string[] =>
      x.studentId
        ? [x.studentId]
        : (x.members || []).map((m: Any) => m.id).filter(Boolean);
    for (const st of s.students || []) {
      expUnits.push({
        key: 'u' + st.id,
        label:
          st.name + (st.studentNo ? '（' + st.studentNo + '）' : ''),
        subs: expReportSubs.filter((x: Any) => ownerIds(x).includes(st.id)),
      });
    }
    for (const x of expReportSubs) {
      for (const uid of ownerIds(x)) {
        if (expUnits.some((u: Any) => u.key === 'u' + uid)) continue;
        const m = (x.members || []).find((mm: Any) => mm.id === uid);
        expUnits.push({
          key: 'u' + uid,
          label: m?.name || uid.slice(0, 8),
          subs: [x],
        });
      }
    }
  } else {
    for (const t of s.teams || []) {
      expUnits.push({
        key: 't' + t.id,
        label: t.name,
        subs: expReportSubs.filter((x: Any) => x.teamId === t.id),
      });
    }
    for (const x of expReportSubs) {
      if (x.teamId && !expUnits.some((u: Any) => u.key === 't' + x.teamId))
        expUnits.push({
          key: 't' + x.teamId,
          label: x.teamName || x.teamId.slice(0, 8),
          subs: [x],
        });
    }
  }
  const shownUnits = bestOnly
    ? expUnits.filter((u: Any) => u.subs.length > 0)
    : expUnits;
  // 单次提交的评估详情：教师表格展开与学生卡片共用
  const subDetail = (sub: Any) => (
    <>
      <p className="muted">
        {sub.teamName || sub.members[0]?.name} · 第 {sub.ordinal} 次
        {sub.mode === 'scan' ? '巡检（GitHub 项目检查，教师触发）' : '提交'} ·{' '}
        {fmt(sub.created)}
        {sub.siteUrl ? (
          <>
            {' · 网站：'}
            <a href={sub.siteUrl} target="_blank" rel="noreferrer">
              {sub.siteUrl}
            </a>
          </>
        ) : null}
        {sub.reportScore ? ` · 报告分 ${sub.reportScore.total}` : ''}
        {!sub.reportScore && sub.reportStatus === 'failed'
          ? ' · 报告评分失败'
          : ''}
        {sub.makeup > 0 ? ` · 补交（扣 ${sub.makeup}%）` : ''} · 快照成员：
        {sub.members.map((m: Any) => m.name).join('、')}
      </p>
      {(sub.status === 'running' || sub.status === 'queued') && (
        <div className="notice" role="status">
          <LoaderCircle size={16} className="spin" />
          <span>
            {sub.status === 'running'
              ? '小课正在评分，通常几分钟内出结果；本页会自动刷新。'
              : '排在评分队列中，轮到后自动开始评分。'}
          </span>
        </div>
      )}
      {sub.reviewPending && (
        <div className="notice" role="status">
          <ShieldCheck size={16} />
          <span>小课已完成评分，成绩待教师复核发布后即可见。</span>
        </div>
      )}
      {sub.error && <div className="feedback error">{sub.error}</div>}
      {sub.report ? (
        <>
          <div className="score-items">
            {sub.report.items.map((i: Any) => (
              <div key={i.id}>
                <strong>
                  {draft.experiments
                    .find((e: Any) => e.id === sub.experimentId)
                    ?.rubric.find((r: Any) => r.id === i.id)?.title || i.id}
                  <span>{i.score} 分</span>
                </strong>
                <p>{i.reason}</p>
                <small>
                    证据:
                    {i.evidence.map((e: string, k: number) => (
                      <span className="evi-line" key={k}>
                        {k + 1}. {e}
                      </span>
                    ))}
                  </small>
              </div>
            ))}
          </div>
          {sub.report.makeup?.discount > 0 && (
            <p className="muted">
              本次为补交提交 · 已按 {sub.report.makeup.discount}%
              扣分（各项分数与总分均已折算）
            </p>
          )}
          {sub.report.limitations?.length > 0 && (
            <div className="questions">
              <strong>尚未核验</strong>
              {sub.report.limitations.map((l: string, i: number) => (
                <p key={i}>{l}</p>
              ))}
            </div>
          )}
          {sub.report.suggestions?.length > 0 && (
            <div className="questions">
              <strong>改进建议</strong>
              {sub.report.suggestions.map((sg: string, i: number) => (
                <p key={i}>{sg}</p>
              ))}
            </div>
          )}
        </>
      ) : (
        <p className="muted py-5">
          {sub.status === 'complete'
            ? '评分已生成，等待教师复核发布。'
            : sub.status === 'queued'
              ? '等待 Pi 连接器领取任务。系统不会生成模拟分数。'
              : '核验结果将在完成后展示。'}
        </p>
      )}
      <div className="button-row">
        {sub.fileIds.map((fid: string) => {
          const f = s.files?.find((x: Any) => x.id === fid);
          const isMd = f && /\.(md|markdown|docx)$/i.test(f.name || '');
          return isMd ? (
            <button
              type="button"
              className="file-link"
              key={fid}
              onClick={() =>
                setMdPreview({ fileId: fid, name: f.name || '作业预览' })
              }
            >
              <FileText size={13} />
              {f.name}
            </button>
          ) : (
            <a className="file-link" href={'/api/files/' + fid} key={fid}>
              <Download size={13} />
              {f?.name || '提交文件'}
            </a>
          );
        })}
      </div>
      <div className="report-actions">
        {sub.status === 'failed' && (
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              mutation('job-action', { id: sub.jobId, action: 'retry' })
            }
          >
            重试评分
          </Button>
        )}
        {teacher && sub.report && (
          <Button size="sm" onClick={() => open('review', { sub })}>
            {sub.published ? '复核 / 调整' : '复核并发布'}
          </Button>
        )}
        {teacher && sub.report && sub.status === 'complete' && (
          <Button
            size="sm"
            variant="outline"
            onClick={() => open('regrade', { submissionId: sub.id })}
          >
            <RefreshCw size={13} />
            重新评估
          </Button>
        )}
        {student && sub.report && (
          <Button
            size="sm"
            variant="outline"
            onClick={() => open('appeal', { submissionId: sub.id })}
          >
            对评分提出申诉
          </Button>
        )}
      </div>
    </>
  );
  const open = (type: string, data: Any = {}) => {
    setForm({});
    setModal({ type, ...data });
    setError('');
  };
  async function act(fn: () => Promise<Any>) {
    setBusy(true);
    setError('');
    try {
      await fn();
      await refresh();
    } catch (e: Any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function mutation(path: string, data: Any, success = '已保存') {
    await act(async () => {
      await call(path, data);
      setNotice(success);
      setModal(null);
      setSiteUrl('');
    });
  }
  async function ensureCourse() {
    if (course) return course.id;
    const r = await call('courses', {});
    chooseCourse(r.id);
    return r.id;
  }
  async function upload(files: FileList | null, asStudent = false) {
    if (!files?.length) return;
    if (!s.user) {
      open('login');
      return;
    }
    await act(async () => {
      if (asStudent && !s.selected) throw Error('请先加入课堂');
      if (asStudent) {
        for (const file of Array.from(files)) {
          if (file.size > 5 * 1024 * 1024)
            throw Error(
              '单个文件不能超过 5 MB（' +
                file.name +
                '），请压缩后再上传',
            );
        }
      }
      const cid = asStudent ? s.selected : await ensureCourse();
      for (const file of Array.from(files)) {
        const data = new FormData();
        data.set(asStudent ? 'classId' : 'courseId', cid);
        data.set('file', file);
        if (asStudent && team) data.set('teamId', team.id);
        const f = await call('upload', data);
        setAttachments((a) => [...a, f]);
      }
      setNotice('文件已上传，可随消息或作业一起提交。');
    });
  }
  // 教师手工补交用的上传：文件归属本课堂（owner=教师），不绑定小组
  async function uploadMakeup(files: FileList | null) {
    if (!files?.length) return;
    await act(async () => {
      if (!s.selected) throw Error('请先选择课堂');
      for (const file of Array.from(files)) {
        if (file.size > 5 * 1024 * 1024)
          throw Error(
            '单个文件不能超过 5 MB（' + file.name + '），请压缩后再上传',
          );
        const data = new FormData();
        data.set('classId', s.selected);
        data.set('file', file);
        const f = await call('upload', data);
        setMakeupFiles((a) => [...a, f]);
      }
      setNotice('文件已上传，可确认补交。');
    });
  }
  async function importCourse(files: File[]) {
    if (!files.length) return;
    let raw: Any;
    try {
      const parsed = JSON.parse(await files[0].text());
      raw = parsed?.course || parsed;
    } catch {
      setError('文件不是有效的 JSON');
      return;
    }
    await act(async () => {
      const r = await call('course-import', { course: raw });
      chooseCourse(r.id);
      setNotice('课程已导入，请检查内容后发布');
    });
  }
  const go = (id: string) => {
    setView(id);
    setDetail(null);
    setAttachments([]);
    setMessage('');
  };
  const changes = studioPublishedDraft
    ? studioDraft.experiments
        .filter(
          (e: Any) =>
            JSON.stringify(e) !==
            JSON.stringify(
              studioPublishedDraft.experiments.find((p: Any) => p.id === e.id),
            ),
        )
        .map((e: Any) => e.title)
    : studioDraft.experiments.map((e: Any) => e.title);
  const cp = (v: string) =>
    act(async () => {
      await navigator.clipboard.writeText(v);
      setNotice('已复制');
    });
  async function sendChat() {
    if (!s.user) {
      open('login');
      return;
    }
    await act(async () => {
      const cid = await ensureCourse();
      await call('chat', {
        courseId: cid,
        message:
          message ||
          '请根据附件整理实验任务与评分草案，不明确的事项请列出问题。',
        fileIds: attachments.map((a) => a.id),
      });
      setMessage('');
      setAttachments([]);
      setNotice('已进入课程分析队列，连接器接入后开始处理。');
    });
  }
  const field = (key: string, value: Any) =>
    setForm((f: Any) => ({ ...f, [key]: value }));
  const headings: Record<string, [string, string, string]> = {
    studio: [
      'COURSE STUDIO',
      '把课程想法，变成学习任务。',
      '交给小课一份文档，在对话中完善，在发布前确认。',
    ],
    courses: [
      'EXPERIMENT LIBRARY',
      '每一次实验，都有明确的标准。',
      admin
        ? '确认内容后发布，课堂里的学生看到的是已发布版本。'
        : teacher
          ? '课程负责人发布的实验内容，你的课堂按此进行。'
          : '每次提交都会立即评分，最终取最高分计成绩。',
    ],
    overview: [
      'CLASS OVERVIEW',
      '每个课堂，独立运转。',
      '查看本课程下教师开设的课堂、学生与小组规模。',
    ],
    feedback: [
      'FEEDBACK',
      '听听大家怎么说。',
      '使用问题与改进意见都汇总在这里。',
    ],
    classes: [
      'MY CLASSES',
      '开设课堂，开始教学。',
      '选择一门课程开设你的课堂，学生凭课堂邀请码加入。',
    ],
    teams: [
      'LEARN TOGETHER',
      '一起构建，一起交付。',
      '使用同一个 Team 完成实验，提交会保存成员快照。',
    ],
    reports: [
      'EVIDENCE & FEEDBACK',
      '让每一分，都有据可查。',
      '查看核验进度、分项反馈和需要你补充的证据。',
    ],
    settings: admin
      ? [
          'WORKSPACE CONNECTIONS',
          '让小课在你的机器上工作。',
          '网站维护课程与成绩，Pi 负责文档理解和实验核验。',
        ]
      : [
          'CLASS SETTINGS',
          '课堂规则与邀请。',
          '调整人数上限、截止时间与自动发布，分享课堂邀请码。',
        ],
  };
  const heading = headings[view] || headings.courses;
  const assistHistory: Any[] = s.assistHistory || [];
  // 本地消息与服务端历史按 角色+内容 去重，refresh 后以服务端历史为准
  const assistMsgs = [
    ...assistHistory,
    ...assistLocal.filter(
      (l) =>
        !assistHistory.some(
          (h) => h.role === l.role && h.content === l.content,
        ),
    ),
  ];
  useEffect(() => {
    const el = assistScrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [assistMsgs.length, assistSending, assistOpen]);
  async function sendAssist() {
    const text = assistText.trim();
    if (!text || assistSending) return;
    if (!s.user) {
      open('login');
      return;
    }
    setAssistText('');
    setAssistSending(true);
    const stamp = Date.now();
    setAssistLocal((l) => [
      ...l,
      { id: 'local-' + stamp, role: 'user', content: text, created: stamp },
    ]);
    try {
      const r = await call('assist', { message: text });
      setAssistLocal((l) => [
        ...l,
        {
          id: 'local-r-' + stamp,
          role: 'assistant',
          content: r.reply,
          created: Date.now(),
        },
      ]);
      refresh();
    } catch (e: Any) {
      setAssistLocal((l) => [
        ...l,
        {
          id: 'local-e-' + stamp,
          role: 'system',
          content: e.message,
          created: Date.now(),
          error: true,
        },
      ]);
    } finally {
      setAssistSending(false);
    }
  }
  const inviteBanners = (list: Any[]) =>
    list?.map((iv: Any) => (
      <div className="invite-banner" key={iv.id}>
        <Mail size={20} />
        <div>
          <strong>{iv.teamName} 邀请你加入</strong>
          <p>接受后自动加入相应课堂。</p>
        </div>
        <Button
          variant="outline"
          onClick={() =>
            mutation('invite-action', { id: iv.id, action: 'decline' })
          }
        >
          拒绝
        </Button>
        <Button
          onClick={() =>
            mutation('invite-action', { id: iv.id, action: 'accept' })
          }
        >
          接受邀请
        </Button>
      </div>
    ));
  const joinEmpty = (
    <>
      <Empty
        title="先加入一个课堂"
        body="输入教师分享给你的课堂邀请码，加入后即可开始实验。"
      >
        <Button onClick={() => open('join')}>输入课堂邀请码</Button>
      </Empty>
      {inviteBanners(s.pendingInvites)}
    </>
  );
  const noClass = (
    <Empty
      title="先开设一个课堂"
      body="选择一门课程开设课堂后，这里才会出现班级、提交与设置。"
    >
      <Button onClick={() => open('newClass')}>开设课堂</Button>
    </Empty>
  );
  return (
    <SidebarProvider>
      <Sidebar className="app-sidebar">
        <SidebarHeader>
          <a className="brand" href="/">
            <span className="brand-mark">
              <Layers3 size={24} />
            </span>
            <span>
              课序<small>COURSE / LOOP</small>
            </span>
          </a>
        </SidebarHeader>
        <SidebarContent>
          <SidebarGroup>
            <SidebarGroupLabel>
              {admin
                ? '课程管理工作台'
                : teacher
                  ? '教学工作空间'
                  : '学习工作空间'}
            </SidebarGroupLabel>
            <SidebarMenu>
              {navs.map(([id, label, Icon]) => (
                <SidebarMenuItem key={id}>
                  <SidebarMenuButton
                    isActive={view === id}
                    onClick={() => go(id)}
                  >
                    <Icon />
                    <span>{label}</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroup>
          <div className="sidebar-course">
            <span className="tiny-label">
              {!s.user ||
              admin ||
              (teacher && (view === 'studio' || view === 'overview') && course)
                ? '当前课程'
                : '当前课堂'}
            </span>
            {!s.user ||
            admin ||
            (teacher &&
              (view === 'studio' || view === 'overview') &&
              course) ? (
              (admin ? s.courses?.length : managedCourses.length) ? (
                <>
                  <strong>{course?.title || '未选择课程'}</strong>
                  <span>
                    {course
                      ? `${course.term} · 草案 v${course.revision}${course.publishedId ? ' · 已发布' : ''}`
                      : '在课程工作台选择课程'}
                  </span>
                </>
              ) : (
                <>
                  <strong>还没有课程</strong>
                  <span>在课程工作台新建</span>
                </>
              )
            ) : s.classes?.length ? (
              <Select
                value={s.selected}
                onValueChange={(v) => {
                  setSelected(String(v));
                  setAttachments([]);
                  setDetail(null);
                }}
              >
                <SelectTrigger className="course-select">
                  <SelectValue>
                    {(v: string) => {
                      const c = s.classes?.find((x: Any) => x.id === v);
                      return c ? `${c.courseTitle} · ${c.name}` : v;
                    }}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {s.classes.map((c: Any) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.courseTitle} · {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : (
              <>
                <strong>{teacher ? '尚未开设课堂' : '尚未加入课堂'}</strong>
                <span>
                  {teacher ? '从「我的课堂」开设' : '使用课堂邀请码加入'}
                </span>
              </>
            )}
            <div className="course-line">
              <i />
            </div>
            <small>从规格到可信交付</small>
          </div>
          {student && (
            <div className="sidebar-join">
              <Button className="primary w-full" onClick={() => open('join')}>
                <Plus size={16} />
                加入课堂
              </Button>
            </div>
          )}
        </SidebarContent>
        <SidebarFooter>
          <div className="sidebar-person">
            <span className="avatar">{s.user?.name?.slice(0, 1) || '课'}</span>
            <div>
              {s.user?.name || '欢迎来到课序'}
              <small>
                {s.user
                  ? s.user.role === 'pending'
                    ? '待完善信息'
                    : admin
                      ? '课程管理员'
                      : teacher
                        ? '教师'
                        : s.user.studentNo || '学生'
                  : '登录后开始协作'}
              </small>
            </div>
            {s.user ? (
              <button
                aria-label="退出登录"
                onClick={() =>
                  act(async () => {
                    await call('auth/logout', {});
                    setSelected('');
                    setView('courses');
                  })
                }
              >
                <LogOut size={16} />
              </button>
            ) : (
              <button onClick={() => open('login')}>登录</button>
            )}
          </div>
        </SidebarFooter>
      </Sidebar>
      <SidebarInset>
        <header className="topbar">
          <div>
            <SidebarTrigger />
            <span>工作空间</span>
            <ChevronRight size={15} />
            <strong>{currentNav[1]}</strong>
          </div>
          <div>
            <span
              className={
                'connection ' +
                (s.health?.online && s.health?.acp ? 'online' : '')
              }
            >
              <i />
              {s.health?.online && s.health?.acp
                ? 'Pi 已连接'
                : s.health?.acpFound === false
                  ? 'Pi 未连接'
                  : s.health?.acpError
                    ? 'Pi 待配置'
                    : 'Pi 未连接'}
            </span>
            {!s.user && (
              <Button size="sm" variant="outline" onClick={() => open('login')}>
                <Mail size={15} />
                邮箱登录
              </Button>
            )}
          </div>
        </header>
        <main className="workspace">
          {error && (
            <div className="feedback error" role="alert">
              {error}
              <button aria-label="关闭错误" onClick={() => setError('')}>
                <X size={16} />
              </button>
            </div>
          )}
          {notice && (
            <div className="feedback" role="status">
              {notice}
              <button aria-label="关闭提示" onClick={() => setNotice('')}>
                <X size={16} />
              </button>
            </div>
          )}
          {busy && (
            <div className="busy-indicator" role="status">
              <LoaderCircle size={16} className="spin" />
              正在处理…
            </div>
          )}
          <div className="page-heading">
            <div className="eyebrow">
              {heading[0]}
              <span>
                {(admin ? course?.term : cls?.term || course?.term) ||
                  '2026 / AUTUMN'}
              </span>
            </div>
            <div className="heading-row">
              <div>
                <h1>{heading[1]}</h1>
                <p>{heading[2]}</p>
              </div>
              {admin ? (
                view === 'studio' && (
                  <Button
                    className="primary"
                    onClick={() => open('newCourse')}
                  >
                    <Plus size={17} />
                    新建课程
                  </Button>
                )
              ) : teacher ? (
                view === 'studio' ? (
                  <Button
                    className="primary"
                    onClick={() => open('newCourse')}
                  >
                    <Plus size={17} />
                    新建课程
                  </Button>
                ) : (
                  view === 'classes' && (
                    <Button className="primary" onClick={() => open('newClass')}>
                      <Plus size={16} />
                      开设课堂
                    </Button>
                  )
                )
              ) : s.user ? null : (
                <Button className="primary" onClick={() => open('login')}>
                  <ArrowUpRight size={17} />
                  进入工作空间
                </Button>
              )}
            </div>
          </div>
          {view === 'studio' && (admin || teacher) && (
            <>
              <section className="panel data-panel">
                <h2>课程管理</h2>
                <div className="lab-grid">
                  {(admin ? s.courses : managedCourses)?.map((c: Any) => (
                    <div
                      className={
                        'lab-card panel' +
                        ((admin ? s.selected : courseSel || s.selectedCourse) ===
                        c.id
                          ? ' chosen'
                          : '')
                      }
                      key={c.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => {
                        if (
                          (admin ? s.selected : courseSel || s.selectedCourse) !==
                          c.id
                        ) {
                          chooseCourse(c.id);
                          setAttachments([]);
                          setDetail(null);
                        }
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          chooseCourse(c.id);
                        }
                      }}
                    >
                      <div className="lab-top">
                        <span className="tag">{c.term}</span>
                        <span className="tag">
                          {c.publishedId ? '已发布' : '草案'}
                        </span>
                      </div>
                      <h2>{c.title}</h2>
                      <p>
                        {c.classCount || 0} 个课堂 · 草案 v{c.revision}
                      </p>
                      <div className="lab-bottom">
                        <span className="lab-status">
                          {(admin ? s.selected : courseSel || s.selectedCourse) ===
                          c.id
                            ? '正在编排'
                            : '点击编排内容'}
                        </span>
                        <span className="lab-actions">
                          <a
                            className="lab-action"
                            href={'/api/course-export?course=' + c.id}
                            download
                            onClick={(e) => e.stopPropagation()}
                          >
                            <Download size={13} />
                            导出
                          </a>
                          {admin && (
                            <button
                              className="lab-action"
                              onClick={(e) => {
                                e.stopPropagation();
                                open('transfer', {
                                  courseId: c.id,
                                  title: c.title,
                                });
                              }}
                            >
                              <UserCog size={13} />
                              移交
                            </button>
                          )}
                          <button
                            className="lab-action danger"
                            aria-label={'删除 ' + c.title}
                            onClick={(e) => {
                              e.stopPropagation();
                              open('delCourse', {
                                courseId: c.id,
                                title: c.title,
                                term: c.term,
                              });
                            }}
                          >
                            <Trash2 size={13} />
                            删除
                          </button>
                        </span>
                      </div>
                    </div>
                  ))}
                  <button
                    className="lab-card panel"
                    onClick={() => open('newCourse')}
                  >
                    <div className="lab-top">
                      <span className="tag">新课程</span>
                    </div>
                    <h2>
                      <Plus size={17} /> 新建课程
                    </h2>
                    <p>空白起步或复制当前课程，之后用对话编排内容。</p>
                  </button>
                  <button
                    className="lab-card panel"
                    onClick={() => importRef.current?.click()}
                  >
                    <div className="lab-top">
                      <span className="tag">JSON</span>
                    </div>
                    <h2>
                      <Download size={17} /> 导入课程
                    </h2>
                    <p>从导出的课程 JSON 文件恢复完整实验内容。</p>
                  </button>
                  <NativeFileInput
                    inputRef={importRef}
                    onPick={(f: File[]) => importCourse(f)}
                    accept=".json,application/json"
                  />
                </div>
              </section>
              <div className="studio-grid">
                <section className="conversation panel">
                  <div className="panel-title">
                    <span>
                      <Sparkles size={18} />
                      与小课协作
                    </span>
                    <span className="tag">
                      {course ? `草案 v${course.revision}` : '草案阶段'}
                    </span>
                  </div>
                  <div className="conversation-body">
                    {studioMessages.length ? (
                      <div className="messages">
                        {studioMessages.map((m: Any) => (
                          <article className={'message ' + m.role} key={m.id}>
                            <div className="message-label">
                              {m.role === 'user' ? '你' : '小课'}
                              <small>{fmt(m.created)}</small>
                            </div>
                            <p>{m.content}</p>
                            {JSON.parse(m.fileIds || '[]').map(
                              (fid: string) => (
                                <a
                                  className="file-link"
                                  href={'/api/files/' + fid}
                                  key={fid}
                                >
                                  <Paperclip size={13} />
                                  {studioFiles.find((f: Any) => f.id === fid)
                                    ?.name || '附件'}
                                </a>
                              ),
                            )}
                          </article>
                        ))}
                      </div>
                    ) : (
                      <>
                        <div className="agent-symbol">
                          <Sparkles size={23} />
                        </div>
                        <h2>从你已有的材料开始</h2>
                        <p>
                          上传教学大纲、实验指导或评分文档。小课
                          会整理任务和评分项，把需要你决定的地方留在这里。
                        </p>
                        <div className="starter-prompts">
                          <button
                            onClick={() =>
                              setMessage(
                                '请检查这四次实验的任务、提交要求和评分标准是否一致。',
                              )
                            }
                          >
                            <FileText size={17} />
                            检查四次实验的一致性
                            <ArrowUpRight size={15} />
                          </button>
                          <button
                            onClick={() =>
                              setMessage(
                                '请根据我上传的课程文档生成实验任务和评分草案。',
                              )
                            }
                          >
                            <Layers3 size={17} />
                            从文档生成课程草案
                            <ArrowUpRight size={15} />
                          </button>
                        </div>
                      </>
                    )}
                    {studioJobs
                      ?.filter((j: Any) => j.status !== 'complete')
                      .slice(0, 3)
                      .map((j: Any) => (
                        <div className="job-note" key={j.id}>
                          <Status value={j.status} />
                          <span>{j.error || '课程分析任务'}</span>
                          {j.status === 'failed' ? (
                            <button
                              onClick={() =>
                                mutation('job-action', {
                                  id: j.id,
                                  action: 'retry',
                                })
                              }
                            >
                              重试
                            </button>
                          ) : ['queued', 'running'].includes(j.status) ? (
                            <button
                              onClick={() =>
                                mutation('job-action', {
                                  id: j.id,
                                  action: 'cancel',
                                })
                              }
                            >
                              取消
                            </button>
                          ) : null}
                        </div>
                      ))}
                    <div className="notice">
                      <CircleHelp size={16} />
                      <span>
                        {s.health?.online
                          ? '有歧义时，小课会在这里追问。'
                          : '连接 Pi 后开始分析。四次实验已预置，可先预览和发布。'}
                      </span>
                    </div>
                  </div>
                  <div className="composer">
                    {attachments.length > 0 && (
                      <div className="attachment-list">
                        {attachments.map((f) => (
                          <span key={f.id}>
                            <FileText size={13} />
                            {f.name}
                            <button
                              aria-label={'移除 ' + f.name}
                              onClick={() =>
                                setAttachments((a) =>
                                  a.filter((x) => x.id !== f.id),
                                )
                              }
                            >
                              <X size={12} />
                            </button>
                          </span>
                        ))}
                      </div>
                    )}
                    <textarea
                      aria-label="给小课的消息"
                      placeholder="描述你的想法，或附上一份文档…"
                      value={message}
                      onChange={(e) => setMessage(e.target.value)}
                    />
                    <div>
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={busy}
                        onClick={() => uploadRef.current?.click()}
                      >
                        <Paperclip size={17} />
                        添加文档
                      </Button>
                      <NativeFileInput
                        inputRef={uploadRef}
                        onPick={(f: FileList) => upload(f)}
                        accept=".md,.txt,.docx,.pdf"
                      />
                      <button
                        className="send"
                        aria-label="发送给小课"
                        disabled={
                          busy || (!message.trim() && !attachments.length)
                        }
                        onClick={sendChat}
                      >
                        <ArrowUp size={18} />
                      </button>
                    </div>
                  </div>
                  <div className="composer-hint">
                    修改先进入草案，确认后才会发布给课堂。
                  </div>
                </section>
                <section className="course-preview">
                  <div className="preview-heading">
                    <span className="tiny-label">课程预览</span>
                    <span className="tag blue">
                      {studioDraft.experiments.length} 次实验
                    </span>
                  </div>
                  <h2>{studioDraft.title}</h2>
                  <p className="muted">{studioDraft.description}</p>
                  <div className="course-facts">
                    <span>32 学时</span>
                    <span>8 周</span>
                    <span>Team 协作</span>
                  </div>
                  {studioDraft.questions?.length > 0 && (
                    <div className="questions">
                      <strong>需要你确认</strong>
                      {studioDraft.questions.map((q: string, i: number) => (
                        <button
                          key={i}
                          onClick={() => setMessage(`关于“${q}”，我的决定是：`)}
                        >
                          {i + 1}. {q}
                          <ArrowUpRight size={14} />
                        </button>
                      ))}
                    </div>
                  )}
                  <div className="experiment-list">
                    {studioDraft.experiments.map((e: Any, i: number) => (
                      <button
                        key={e.id}
                        className="experiment-card"
                        onClick={() => {
                          go('courses');
                          setDetail(e);
                        }}
                      >
                        <div className="experiment-number">
                          {String(i + 1).padStart(2, '0')}
                        </div>
                        <div>
                          <div className="experiment-meta">
                            {e.week}
                            <span>
                              {e.grading === 'none'
                                ? '不计分'
                                : e.rubric.reduce(
                                    (n: number, r: Any) => n + r.max,
                                    0,
                                  ) + ' 分'}
                            </span>
                          </div>
                          <h3>{e.title}</h3>
                          <p>{e.summary}</p>
                        </div>
                        <ChevronRight size={17} />
                      </button>
                    ))}
                  </div>
                  <div className="preview-bottom">
                    <span>
                      <span className="dot" />
                      {studioRelease
                        ? `已发布 v${studioRelease.revision}`
                        : '预置课程 · 待发布'}
                    </span>
                    <Button variant="outline" onClick={() => go('courses')}>
                      查看完整草案
                      <ArrowUpRight size={16} />
                    </Button>
                  </div>
                </section>
              </div>
            </>
          )}
          {view === 'overview' && (admin || teacher) && (
            <>
              {!course ? (
                <Empty
                  title="先选择一门课程"
                  body="在课程工作台选择或新建课程后，这里会显示该课程下的全部课堂。"
                />
              ) : (
                <>
                  <div className="toolbar">
                    <span className="muted">
                      {studioClasses.length} 个课堂 ·
                      教师凭课堂邀请码招收学生
                    </span>
                  </div>
                  <div className="teams-grid">
                    {studioClasses.map((c: Any) => (
                      <section className="panel team-card" key={c.id}>
                        <div className="section-heading">
                          <div className="team-title">
                            <span className="team-icon">
                              <School size={22} />
                            </span>
                            <div>
                              <h2>{c.name}</h2>
                              <span className="muted">{c.teacherName}</span>
                            </div>
                          </div>
                        </div>
                        <div className="member">
                          <Users size={16} />
                          <div>
                            <strong>{c.students} 位学生</strong>
                            <small>
                              {c.teams} 个 Team · 截止 {deadlineLabel(c)}
                            </small>
                          </div>
                        </div>
                        <div className="button-row">
                          {c.isPrimary ? (
                            <span className="tag green">
                              主课堂 · 统一设置截止时间
                            </span>
                          ) : (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() =>
                                act(async () => {
                                  await call('course-primary', {
                                    courseId: course?.id,
                                    classId: c.id,
                                  });
                                  setNotice(
                                    '已设为主课堂，其截止时间对本课程全部课堂生效',
                                  );
                                })
                              }
                            >
                              设为主课堂
                            </Button>
                          )}
                        </div>
                      </section>
                    ))}
                  </div>
                  {!studioClasses.length && (
                    <Empty
                      title="还没有课堂"
                      body="教师注册后可以在「我的课堂」选择本课程开设课堂。"
                    />
                  )}
                </>
              )}
            </>
          )}
          {view === 'feedback' && admin && (
            <>
              <div className="toolbar">
                <span className="muted">
                  {s.feedbackList?.length || 0} 条意见 ·
                  来自「问小课」面板的提交，按时间倒序
                </span>
              </div>
              {s.feedbackList?.length ? (
                <section className="panel">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>时间</TableHead>
                        <TableHead>用户</TableHead>
                        <TableHead>内容</TableHead>
                        <TableHead>状态</TableHead>
                        <TableHead>操作</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {s.feedbackList.map((f: Any) => (
                        <TableRow key={f.id}>
                          <TableCell>{fmt(f.created)}</TableCell>
                          <TableCell>
                            {f.userName}
                            <div className="muted">
                              {f.userEmail} ·{' '}
                              {f.userRole === 'admin'
                                ? '管理员'
                                : f.userRole === 'teacher'
                                  ? '教师'
                                  : '学生'}
                            </div>
                          </TableCell>
                          <TableCell className="fb-content">
                            {f.content}
                          </TableCell>
                          <TableCell>
                            <span
                              className={
                                'tag ' +
                                (f.status === 'open' ? 'amber' : 'blue')
                              }
                            >
                              {f.status === 'open' ? '待处理' : '已处理'}
                            </span>
                          </TableCell>
                          <TableCell>
                            <Button
                              variant="outline"
                              size="sm"
                              disabled={busy}
                              onClick={() =>
                                mutation(
                                  'feedback-action',
                                  {
                                    id: f.id,
                                    action:
                                      f.status === 'open' ? 'close' : 'open',
                                  },
                                  f.status === 'open'
                                    ? '已标记处理'
                                    : '已重新打开',
                                )
                              }
                            >
                              {f.status === 'open' ? '标记已处理' : '重新打开'}
                            </Button>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </section>
              ) : (
                <Empty
                  title="暂无意见"
                  body="用户通过右下角「问小课」面板提交的改进意见会显示在这里。"
                />
              )}
            </>
          )}
          {view === 'classes' && teacher && (
            <>
              <div className="toolbar">
                <span className="muted">
                  {s.classes?.length || 0} 个课堂 · 每个课堂相互独立
                </span>
              </div>
              <div className="teams-grid">
                {s.classes?.map((c: Any) => (
                  <section className="panel team-card" key={c.id}>
                    <div className="section-heading">
                      <div className="team-title">
                        <span className="team-icon">
                          <GraduationCap size={22} />
                        </span>
                        <div>
                          <h2>{c.name}</h2>
                          <span className="muted">
                            {c.courseTitle} · {c.term}
                          </span>
                        </div>
                      </div>
                      {s.selected === c.id ? (
                        <span className="tag blue">当前课堂</span>
                      ) : (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setSelected(c.id);
                            go('courses');
                          }}
                        >
                          进入课堂
                        </Button>
                      )}
                    </div>
                    <div className="member">
                      <KeyRound size={16} />
                      <div>
                        <strong>课堂邀请码 {c.joinCode}</strong>
                        <small>
                          小组上限 {c.maxSize} 人 · 截止{' '}
                          {deadlineLabel(c)}
                        </small>
                      </div>
                      <button
                        className="text-action"
                        onClick={() => cp(c.joinCode)}
                      >
                        复制
                      </button>
                    </div>
                  </section>
                ))}
              </div>
              {!s.classes?.length && (
                <Empty
                  title="还没有课堂"
                  body="选择一门课程开设你的课堂，学生会通过课堂邀请码加入。"
                >
                  <Button onClick={() => open('newClass')}>开设课堂</Button>
                </Empty>
              )}
            </>
          )}
          {view === 'courses' && (
            <>
              {student && !cls ? (
                joinEmpty
              ) : teacher && !cls ? (
                noClass
              ) : (
                <>
                  {s.files?.filter((f: Any) => !f.classId).length > 0 && (
                    <section className="panel data-panel">
                      <h2>课程文档与素材</h2>
                      {s.files
                        .filter((f: Any) => !f.classId)
                        .map((f: Any) => (
                          <div className="member" key={f.id}>
                            <FileText size={18} />
                            {/\.(md|markdown|docx)$/i.test(f.name || '') ? (
                              <button
                                type="button"
                                className="file-link"
                                onClick={() =>
                                  setMdPreview({
                                    fileId: f.id,
                                    name: f.name || '素材预览',
                                  })
                                }
                              >
                                <FileText size={14} />
                                {f.name}
                              </button>
                            ) : (
                              <a
                                className="file-link"
                                href={'/api/files/' + f.id}
                              >
                                {f.name}
                              </a>
                            )}
                            <span className="tag">
                              {f.visibility === 'student'
                                ? '学生可见'
                                : '教师内部'}
                            </span>
                            {canManageCurrent && (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() =>
                                  mutation('file-visibility', {
                                    id: f.id,
                                    shared: f.visibility !== 'student',
                                  })
                                }
                              >
                                {f.visibility === 'student'
                                  ? '设为内部'
                                  : '共享给学生'}
                              </Button>
                            )}
                            {canManageCurrent && (
                              <button
                                className="text-action danger"
                                onClick={() =>
                                  open('delFile', {
                                    fileId: f.id,
                                    name: f.name,
                                  })
                                }
                              >
                                删除
                              </button>
                            )}
                          </div>
                        ))}
                    </section>
                  )}
                  <div className="toolbar">
                    <span className="muted">
                      {canManageCurrent
                        ? '确认内容后发布，学生看到的是已发布版本。'
                        : teacher
                          ? '以下为课程负责人发布的实验内容；如需修改请在「课程工作台」编排。'
                          : s.release
                            ? '以下是已发布的实验要求。'
                            : '实验发布后即可提交作业。'}
                    </span>
                    {canManageCurrent && (
                      <Button
                        disabled={
                          busy ||
                          !course ||
                          (!!s.release &&
                            !!course.revision &&
                            course.revision === s.release.revision)
                        }
                        onClick={() => open('publish')}
                      >
                        <Send size={16} />
                        预览并发布
                      </Button>
                    )}
                  </div>
                  <div className="lab-grid">
                    {(s.user && !admin && !s.release
                      ? []
                      : draft.experiments
                    ).map((e: Any, i: number) => (
                      <button
                        className={
                          'lab-card panel ' +
                          (detail?.id === e.id ? 'chosen' : '')
                        }
                        key={e.id}
                        onClick={() => {
                          setDetail(e);
                          setAttachments([]);
                        }}
                      >
                        <div className="lab-top">
                          <span className="experiment-number">0{i + 1}</span>
                          <span className="tag">{e.week}</span>
                          {makeupOf(e.id) && (
                            <span className="tag">
                              补交 −{makeupOf(e.id).discount}%
                            </span>
                          )}
                          <span className="tag blue">
                            {e.grading === 'individual'
                              ? '个人判分'
                              : e.grading === 'none'
                                ? '无需提交'
                                : '小组判分'}
                          </span>
                        </div>
                        <h2>{e.title}</h2>
                        <p>{e.summary}</p>
                        <div className="lab-bottom">
                          <span>
                            {e.grading === 'individual'
                              ? '个人提交'
                              : e.grading === 'none'
                                ? '不计成绩'
                                : 'Team 提交'}
                          </span>
                          <span>
                            {e.grading !== 'none' && (
                              <>
                                {e.rubric.reduce(
                                  (n: number, r: Any) => n + r.max,
                                  0,
                                )}{' '}
                                分
                              </>
                            )}
                            <ArrowUpRight size={16} />
                          </span>
                        </div>
                      </button>
                    ))}
                  </div>
                  {s.user && !admin && !s.release && (
                    <Empty
                      title="实验尚未发布"
                      body={
                        teacher
                          ? canManageCurrent
                            ? draftIssues.length
                              ? `你是本课程负责人。当前草案还有 ${draftIssues.length} 项待确认，清空后才能发布（发布入口在右上「预览并发布」）。`
                              : '你是本课程负责人。点右上「预览并发布」即可发布当前草案，学生随后就能看到。'
                            : '课程负责人发布实验后，你的课堂即可开始。'
                          : '等待课程负责人发布实验任务。'
                      }
                    >
                      {canManageCurrent && (
                        <div className="button-row">
                          <Button
                            variant="outline"
                            onClick={() => go('studio')}
                          >
                            到课程工作台看草案
                          </Button>
                          {draftIssues.length ? (
                            <Button
                              variant="outline"
                              onClick={() => go('studio')}
                            >
                              去课程工作台补充
                            </Button>
                          ) : (
                            <Button
                              disabled={busy || !course}
                              onClick={() => open('publish')}
                            >
                              <Send size={16} />
                              预览并发布
                            </Button>
                          )}
                        </div>
                      )}
                      {canManageCurrent && draftIssues.length > 0 && (
                        <ul className="issue-list">
                          {draftIssues.map((it: Any, i: number) => (
                            <li key={i}>
                              <strong>{it.where}</strong>：{it.q}
                            </li>
                          ))}
                        </ul>
                      )}
                    </Empty>
                  )}
                  {detail && (
                    <section className="panel detail-panel">
                      <div className="section-heading">
                        <div>
                          <span className="tiny-label">EXPERIMENT DETAILS</span>
                          <h2>{detail.title}</h2>
                          <span className="tag blue">
                            {detail.grading === 'none'
                              ? '无需提交'
                              : detailIndividual
                                ? '个人判分'
                                : '小组判分'}
                          </span>
                        </div>
                        <button
                          aria-label="收起实验详情"
                          onClick={() => setDetail(null)}
                        >
                          <X size={19} />
                        </button>
                      </div>
                      <div className="detail-columns">
                        <div>
                          <h3>任务与约束</h3>
                          <p className="prose-text">{detail.task}</p>
                          <h3>提交清单</h3>
                          {detail.grading === 'none' ? (
                            <p className="muted">
                              本实验为学习实践型，无需提交作业。
                            </p>
                          ) : (
                            <ul>
                              {detail.deliverables.map((d: string) => (
                                <li key={d}>{d}</li>
                              ))}
                            </ul>
                          )}
                          <h3>课程素材</h3>
                          {detail.sourceFiles?.map((f: string) => (
                            <a
                              className="file-link"
                              href={'/materials/' + f + '.zip'}
                              key={f}
                            >
                              <Download size={14} />
                              {f}.zip
                            </a>
                          ))}
                        </div>
                        <div>
                          <h3>评分标准</h3>
                          {detail.grading === 'none' ? (
                            <p className="muted">
                              本实验不计成绩，完成后继续下一个实验即可。
                            </p>
                          ) : (
                            detail.rubric.map((r: Any) => (
                              <div className="rubric-row" key={r.id}>
                                <div>
                                  <strong>{r.title}</strong>
                                  <p>{r.criteria}</p>
                                </div>
                                <span>{r.max} 分</span>
                              </div>
                            ))
                          )}
                        </div>
                      </div>
                      {student && detail.grading === 'repo' && (
                        <div className="submission-box">
                          <h3>本项目由教师手工触发检查</h3>
                          <p className="muted">
                            无需提交作业：教师触发一次，小课读取本组仓库的全部提交历史并按「是否持续开发」评分。
                          </p>
                          <p className="muted">
                            请在「我的 Team」填好仓库地址并保持提交；仓库为空或无提交会直接影响得分。
                          </p>
                        </div>
                      )}
                      {student && detail.grading !== 'none' && detail.grading !== 'repo' && (
                        <div className="submission-box">
                          <h3>
                            {detailIndividual ? '提交我的成果' : '提交本组成果'}
                          </h3>
                          {effDeadline(cls) && (
                            <p className="muted">
                              提交截止：{deadlineLabel(cls)}
                            </p>
                          )}
                          {classMakeup && (
                            <p className="muted">
                              补交窗口（
                              {makeupInherited ? '主课堂统一' : '本课堂'}）：
                              {fmt(classMakeup.start)} –{' '}
                              {fmt(classMakeup.end)} · 截止后补交的提交按原分扣除{' '}
                              {classMakeup.discount}%
                            </p>
                          )}
                          {!team && !detailIndividual ? (
                            <p className="muted">
                              请先在“我的 Team”创建或加入小组。
                            </p>
                          ) : (
                            <>
                              <p className="muted">
                                {detailIndividual
                                  ? `${s.user.name} · 个人判分实验，无需小组，以你本人名义提交。`
                                  : `${team.name} · `}
                                支持 ZIP、Markdown、DOCX、PDF、TXT/CSV/JSON 与
                                PNG/JPG/MP4，单个文件不超过 5 MB。DOCX
                                与可复制文本的 PDF 会自动提取正文评分；扫描版 PDF 和旧版
                                .doc 读不到正文，请另存为 DOCX/PDF 或改交 Markdown。
                              </p>
                              <NativeFileInput
                                visible
                                accept=".md,.markdown,.txt,.docx,.pdf,.zip,.json,.jsonl,.csv,.py,.png,.jpg,.jpeg,.mp4"
                                onPick={(f: FileList) => upload(f, true)}
                              />
                              <div className="attachment-list">
                                {attachments.map((f) => (
                                  <span key={f.id}>
                                    {f.name}
                                    <button
                                      aria-label="移除附件"
                                      onClick={() =>
                                        setAttachments((a) =>
                                          a.filter((x) => x.id !== f.id),
                                        )
                                      }
                                    >
                                      <X size={12} />
                                    </button>
                                  </span>
                                ))}
                              </div>
                              <Input
                                placeholder="网站地址（如 https://你的名字.github.io/项目/，网页作业按此实抓评分）"
                                value={siteUrl}
                                onChange={(e) => setSiteUrl(e.target.value)}
                              />
                              <textarea
                                className="text-area"
                                placeholder="说明分工、运行方式及需要核验的内容"
                                value={message}
                                onChange={(e) => setMessage(e.target.value)}
                              />
                              <div className="button-row">
                                <Button
                                  disabled={
                                    busy ||
                                    !attachments.length ||
                                    formalUsed >= 3 ||
                                    (!detailIndividual &&
                                      team.leader !== s.user.id)
                                  }
                                  onClick={() => open('formal')}
                                >
                                  提交作业
                                </Button>
                                <span className="muted">
                                  {formalUsed >= 3
                                    ? '提交次数已用完（3 次，含补交），取最高分计成绩。'
                                    : detailIndividual
                                      ? `以你本人名义提交，每个实验最多 3 次（已用 ${formalUsed} 次，补交也计入），每次都会评分，取最高分计成绩。`
                                      : `由组长提交，每个实验最多 3 次（已用 ${formalUsed} 次，补交也计入），每次都会评分，取最高分计成绩。`}
                                </span>
                              </div>
                              <div className="submit-status">
                                  <strong>
                                    提交记录（{expSubs.length}/3）
                                  </strong>
                                  {expSubs.length === 0 && (
                                    <small className="muted">
                                      还没有提交记录。提交后，每次提交的状态与分数都会显示在这里。
                                    </small>
                                  )}
                                  {expSubs.map((sub: Any) => (
                                    <div
                                      className="submit-status-row"
                                      key={sub.id}
                                    >
                                      <span className="tag">
                                        第 {sub.ordinal} 次
                                        {sub.mode === 'scan' ? '巡检' : ''}
                                      </span>
                                      {sub.makeup > 0 && (
                                        <span className="tag">
                                          补交 −{sub.makeup}%
                                        </span>
                                      )}
                                      <Status value={sub.status} />
                                      {sub.status === 'complete' &&
                                      sub.report ? (
                                        <strong>
                                          {sub.report.total} 分
                                          {sub.isBest ? ' · 最高分' : ''}
                                        </strong>
                                      ) : sub.status === 'complete' ? (
                                        <span className="muted">
                                          已评分，待教师发布
                                        </span>
                                      ) : sub.status === 'failed' ? (
                                        <span className="muted">
                                          评分失败，请到「作业评估」重试
                                        </span>
                                      ) : (
                                        <span className="muted">
                                          小课评分中…
                                        </span>
                                      )}
                                      <small className="muted">
                                        {fmt(sub.created)}
                                      </small>
                                    </div>
                                  ))}
                                  {expSubs.length > 0 && (
                                    <small className="muted">
                                      提交成功后状态会自动更新；评分详情与改进建议在「作业评估」查看。
                                    </small>
                                  )}
                                </div>
                            </>
                          )}
                        </div>
                      )}
                    </section>
                  )}
                </>
              )}
            </>
          )}
          {view === 'teams' &&
            (!s.user ? (
              <Empty
                title="用邮箱加入你的学习小组"
                body="注册后加入课堂，创建 Team 或接受同学的邀请。"
              >
                <Button onClick={() => open('login')}>注册 / 登录</Button>
              </Empty>
            ) : student && !cls ? (
              joinEmpty
            ) : teacher && !cls ? (
              noClass
            ) : (
              <>
                <div className="toolbar">
                  <span>
                    {teacher
                      ? `${s.students?.length || 0} 位学生 · ${s.teams?.length || 0} 个 Team`
                      : `每组最多 ${cls?.maxSize || 4} 人 · 同一课堂只能加入一个 Team`}
                  </span>
                  {teacher
                    ? cls?.joinCode && (
                        <span className="button-row">
                          <Button
                            variant="outline"
                            onClick={() => cp(cls.joinCode)}
                          >
                            <Copy size={15} />
                            课堂邀请码：{cls.joinCode}
                          </Button>
                          <Button
                            variant="outline"
                            onClick={() => {
                              window.location.href =
                                '/api/class-roster?scope=member&classId=' +
                                encodeURIComponent(s.selected);
                            }}
                          >
                            <Download size={15} />
                            导出个人名单
                          </Button>
                          <Button
                            variant="outline"
                            onClick={() => {
                              window.location.href =
                                '/api/class-roster?scope=team&format=xlsx&classId=' +
                                encodeURIComponent(s.selected);
                            }}
                          >
                            <Download size={15} />
                            导出小组名单
                          </Button>
                        </span>
                      )
                    : !team && (
                        <Button onClick={() => open('createTeam')}>
                          <Plus size={16} />
                          创建 Team
                        </Button>
                      )}
                </div>
                {s.invites
                  ?.filter(
                    (i: Any) =>
                      i.status === 'pending' && i.email === s.user.email,
                  )
                  .map((iv: Any) => (
                    <div className="invite-banner" key={iv.id}>
                      <Mail size={20} />
                      <div>
                        <strong>{iv.teamName} 邀请你加入</strong>
                        <p>接受后将成为这个 Team 的成员。</p>
                      </div>
                      <Button
                        variant="outline"
                        onClick={() =>
                          mutation('invite-action', {
                            id: iv.id,
                            action: 'decline',
                          })
                        }
                      >
                        拒绝
                      </Button>
                      <Button
                        onClick={() =>
                          mutation('invite-action', {
                            id: iv.id,
                            action: 'accept',
                          })
                        }
                      >
                        接受邀请
                      </Button>
                    </div>
                  ))}
                <div className="teams-grid">
                  {s.teams?.map((t: Any) => (
                    <section className="panel team-card" key={t.id}>
                      <div className="section-heading">
                        <div className="team-title">
                          <span className="team-icon">
                            <Users size={22} />
                          </span>
                          <div>
                            <h2>{t.name}</h2>
                            <span className="muted">
                              {t.members.length} / {cls?.maxSize || 4} 人
                            </span>
                          </div>
                        </div>
                        {t.leader === s.user.id && (
                          <span className="button-row">
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() =>
                                open('renameTeam', {
                                  teamId: t.id,
                                  name: t.name,
                                })
                              }
                            >
                              <Pencil size={15} />
                              改名
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => open('invite', { teamId: t.id })}
                            >
                              <Plus size={15} />
                              邀请
                            </Button>
                          </span>
                        )}
                      </div>
                      {t.members.map((m: Any) => (
                        <div className="member" key={m.id}>
                          <span className="avatar">{m.name.slice(0, 1)}</span>
                          <div>
                            <strong>{m.name}</strong>
                            <small>
                              {m.email} · {m.studentNo}
                            </small>
                          </div>
                          {t.leader === m.id ? (
                            <span className="tag blue">组长</span>
                          ) : (
                            <>
                              {t.leader === s.user.id && (
                                <>
                                  <button
                                    className="text-action"
                                    onClick={() =>
                                      open('teamConfirm', {
                                        teamId: t.id,
                                        userId: m.id,
                                        action: 'transfer',
                                        label: `将组长转让给 ${m.name}`,
                                      })
                                    }
                                  >
                                    转让
                                  </button>
                                  <button
                                    className="text-action danger"
                                    onClick={() =>
                                      open('teamConfirm', {
                                        teamId: t.id,
                                        userId: m.id,
                                        action: 'remove',
                                        label: `移除成员 ${m.name}`,
                                      })
                                    }
                                  >
                                    移除
                                  </button>
                                </>
                              )}
                            </>
                          )}
                        </div>
                      ))}
                      {(t.repo ||
                        t.members.some((m: Any) => m.id === s.user.id)) && (
                        <div className="member">
                          <span className="avatar">
                            <Link2 size={15} />
                          </span>
                          <div>
                            {t.repo ? (
                              <>
                                <a
                                  href={t.repo}
                                  target="_blank"
                                  rel="noreferrer"
                                >
                                  {t.repo}
                                </a>
                                <small>提交核验时会参考该仓库</small>
                              </>
                            ) : (
                              <small className="muted">
                                尚未设置 GitHub 仓库地址
                              </small>
                            )}
                          </div>
                          {t.repo && (
                            <button
                              className="text-action"
                              onClick={() => cp(t.repo)}
                            >
                              复制
                            </button>
                          )}
                          {t.members.some((m: Any) => m.id === s.user.id) && (
                            <button
                              className="text-action"
                              onClick={() => {
                                open('repo', { teamId: t.id });
                                setForm({ repo: t.repo || '' });
                              }}
                            >
                              {t.repo ? '修改' : '设置'}
                            </button>
                          )}
                        </div>
                      )}
                      {student && t.leader !== s.user.id && (
                        <Button
                          className="mt-4"
                          variant="outline"
                          onClick={() =>
                            open('teamConfirm', {
                              teamId: t.id,
                              action: 'leave',
                              label: '退出这个 Team',
                            })
                          }
                        >
                          退出小组
                        </Button>
                      )}
                    </section>
                  ))}
                </div>
                {!s.teams?.length && (
                  <Empty
                    title="还没有 Team"
                    body={
                      teacher
                        ? '学生加入课堂后，可以自行组队并邀请同学。'
                        : '创建你的小组，或请组长使用你的邮箱发出邀请。'
                    }
                  />
                )}
                {teacher && (
                  <section className="panel data-panel">
                    <h2>课堂学生</h2>
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>姓名</TableHead>
                          <TableHead>学号</TableHead>
                          <TableHead>邮箱</TableHead>
                          <TableHead>组队状态</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {s.students?.map((m: Any) => (
                          <TableRow key={m.id}>
                            <TableCell>{m.name}</TableCell>
                            <TableCell>{m.studentNo}</TableCell>
                            <TableCell>{m.email}</TableCell>
                            <TableCell>
                              {s.teams?.find((t: Any) => t.id === m.teamId)
                                ?.name || '尚未组队'}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </section>
                )}
              </>
            ))}
          {view === 'reports' &&
            (student && !cls ? (
              joinEmpty
            ) : teacher && !cls ? (
              noClass
            ) : (
              <>
                <div className="toolbar">
                  <span className="muted">
                    {s.submissions?.length || 0} 次提交 · 系统异常不会直接计零分
                  </span>
                  <div className="button-row">
                    <Button variant="outline" size="sm" onClick={refresh}>
                      <RefreshCw size={14} />
                      刷新
                    </Button>
                    {teacher && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={async () => {
                          const exps: Any[] = (draft.experiments || []).filter(
                            (e: Any) => e.grading !== 'none',
                          );
                          const subs: Any[] = s.submissions || [];
                          const teams: Any[] = s.teams || [];
                          // 一名学生一行：名单里的学生 + 有提交但不在名单里的学生
                          const units: Any[] = (s.students || []).map(
                            (st: Any) => ({
                              id: st.id,
                              name: st.name || '',
                              studentNo: st.studentNo || '',
                              email: st.email || '',
                              teamId: st.teamId || '',
                            }),
                          );
                          const seen = new Set(units.map((u: Any) => u.id));
                          for (const x of subs) {
                            // 个人提交者 + 团队提交里不在名单的成员，都要补一行
                            const owners: Any[] = x.studentId
                              ? [{ id: x.studentId, ...(x.members?.[0] || {}) }]
                              : x.members || [];
                            for (const m of owners) {
                              if (!m.id || seen.has(m.id)) continue;
                              seen.add(m.id);
                              units.push({
                                id: m.id,
                                name: m.name || '',
                                studentNo: m.studentNo || '',
                                email: m.email || '',
                                teamId: x.teamId || '',
                              });
                            }
                          }
                          // 每个实验取该学生（个人判分）或其小组（小组/巡检）最高分的那次。
                          // 个人判分实验里若有团队提交（studentId 空、只有 teamId），
                          // 按 members[].id 把该提交分数归到每个成员行。
                          const best = (e: Any, u: Any): number | null => {
                            const individual = e.grading === 'individual';
                            const owner = individual ? u.id : u.teamId;
                            if (!owner) return null;
                            let top: number | null = null;
                            for (const x of subs) {
                              if (x.experimentId !== e.id) continue;
                              if (individual) {
                                const mine =
                                  x.studentId === owner ||
                                  (x.members || []).some(
                                    (m: Any) => m.id === owner,
                                  );
                                if (!mine) continue;
                              } else if (x.teamId !== owner) continue;
                              const t = x.report?.total;
                              if (
                                typeof t === 'number' &&
                                Number.isFinite(t) &&
                                (top === null || t > top)
                              )
                                top = t;
                            }
                            return top;
                          };
                          const header = [
                            '姓名',
                            '学号',
                            '邮箱',
                            '小组',
                            ...exps.map((e: Any) => e.title),
                          ];
                          const rows: any[][] = [header];
                          for (const u of units) {
                            const scores = exps.map((e: Any) => best(e, u));
                            rows.push([
                              u.name,
                              u.studentNo,
                              u.email,
                              u.teamId
                                ? teams.find((t: Any) => t.id === u.teamId)?.name || ''
                                : '（未分组）',
                              ...scores.map((v) => (v === null ? '' : v)),
                            ]);
                          }
                          const buf = await buildXlsx([
                            {
                              name: '成绩',
                              rows,
                              widths: [12, 18, 26, 18, ...exps.map(() => 22)],
                            },
                          ]);
                          const a = document.createElement('a');
                          const blobUrl = URL.createObjectURL(
                            new Blob([buf], {
                              type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
                            }),
                          );
                          a.href = blobUrl;
                          a.download =
                            '成绩-' +
                            (cls?.name || '课堂').replace(/[\\/\x00-\x1f]/g, '_') +
                            '.xlsx';
                          a.click();
                          URL.revokeObjectURL(blobUrl);
                        }}
                      >
                        <Download size={14} />
                        导出成绩
                      </Button>
                    )}
                    {teacher && (
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={busy}
                        onClick={() =>
                          open('retryAll', {
                            count: (s.submissions || []).filter(
                              (x: Any) => x.status === 'failed',
                            ).length,
                          })
                        }
                      >
                        <RefreshCw size={14} />
                        一键重试
                      </Button>
                    )}
                  </div>
                </div>
                {teacher ? (
                  <>
                    <div className="exp-tabs">
                      {reportExps.map((e: Any) => {
                        const subs = (s.submissions || []).filter(
                          (x: Any) => x.experimentId === e.id,
                        );
                        const graded = subs.filter((x: Any) => x.report);
                        const avg = graded.length
                          ? Math.round(
                              (graded.reduce(
                                (n: number, x: Any) => n + (x.report.total || 0),
                                0,
                              ) /
                                graded.length) *
                                10,
                            ) / 10
                          : null;
                        return (
                          <button
                            className={
                              'exp-tab' +
                              (e.id === activeReportExp ? ' active' : '')
                            }
                            key={e.id}
                            onClick={() => {
                              setReportExp(e.id);
                              setOpenSub('');
                            }}
                          >
                            <strong>{e.title}</strong>
                            <small>
                              {subs.length} 次提交
                              {avg !== null ? ` · 均分 ${avg}` : ''}
                            </small>
                          </button>
                        );
                      })}
                    </div>
                    <div className="toolbar">
                      <span className="muted">
                        {expReportSubs.length} 次提交 · 系统异常不会直接计零分
                      </span>
                      <label className="switch-label">
                        隐藏未提交
                        <Switch
                          checked={!!bestOnly}
                          onCheckedChange={(v) => setBestOnly(!!v)}
                        />
                      </label>
                    </div>
                    {shownUnits.length === 0 ? (
                      <Empty
                        title="该实验还没有提交"
                        body={
                          expIndividual
                            ? '学生提交作业后，列表和评分会出现在这里。'
                            : '小组上传作业成果后，列表和评分会出现在这里。'
                        }
                      />
                    ) : (
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>
                              {expIndividual ? '学生' : '小组'}
                            </TableHead>
                            <TableHead>
                              {activeExpDetail?.grading === 'repo'
                                ? '巡检次数'
                                : '提交次数'}
                            </TableHead>
                            <TableHead>最高分</TableHead>
                            {!!activeExpDetail?.reportRubric?.length && (
                              <TableHead>报告分</TableHead>
                            )}
                            <TableHead>状态</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {shownUnits.map((u: Any) => {
                            const best = u.subs
                              .filter((x: Any) => x.report)
                              .sort((a: Any, b: Any) => {
                                const d = (b.report.total || 0) - (a.report.total || 0);
                                return d !== 0 ? d : b.ordinal - a.ordinal;
                              })[0];
                            const bestReport = u.subs
                              .filter((x: Any) => x.reportScore)
                              .sort((a: Any, b: Any) => {
                                const d =
                                  (b.reportScore.total || 0) -
                                  (a.reportScore.total || 0);
                                return d !== 0 ? d : b.ordinal - a.ordinal;
                              })[0];
                            const stat =
                              u.subs.length === 0
                                ? 'none'
                                : u.subs.some(
                                      (x: Any) =>
                                        x.status === 'running' ||
                                        x.status === 'queued',
                                    )
                                  ? 'running'
                                  : u.subs.some((x: Any) => x.status === 'failed')
                                    ? 'failed'
                                    : 'complete';
                            return (
                              <Fragment key={u.key}>
                                <TableRow className="unit-row">
                                  <TableCell>
                                    <strong>{u.label}</strong>
                                  </TableCell>
                                  <TableCell>{u.subs.length}/3</TableCell>
                                  <TableCell>
                                    {best ? (
                                      <strong>{best.report.total}</strong>
                                    ) : (
                                      '—'
                                    )}
                                  </TableCell>
                                  {!!activeExpDetail?.reportRubric?.length && (
                                    <TableCell>
                                      {bestReport ? (
                                        <strong>
                                          {bestReport.reportScore.total}
                                        </strong>
                                      ) : (
                                        '—'
                                      )}
                                    </TableCell>
                                  )}
                                  <TableCell>
                                    {stat === 'none' ? (
                                      <span className="tag">未提交</span>
                                    ) : stat === 'running' ? (
                                      <span className="tag blue">评分中</span>
                                    ) : stat === 'failed' ? (
                                      <span className="tag amber">
                                        有失败，可重试
                                      </span>
                                    ) : (
                                      <span className="tag green">已完成</span>
                                    )}
                                  </TableCell>
                                </TableRow>
                                {u.subs.length > 0 && (
                                  <TableRow className="sub-detail-row">
                                    <TableCell
                                      colSpan={
                                        activeExpDetail?.reportRubric?.length
                                          ? 5
                                          : 4
                                      }
                                    >
                                      <div className="sub-detail sub-detail-fixed">
                                        {u.subs.map((sub: Any) => (
                                          <Fragment key={sub.id}>
                                            <div className="button-row">
                                              <span className="tag">
                                                第 {sub.ordinal} 次
                                              </span>
                                              <Status value={sub.status} />
                                              {sub.report && (
                                                <strong>
                                                  {sub.report.total} 分
                                                  {sub.isBest
                                                    ? ' · 最高分'
                                                    : ''}
                                                </strong>
                                              )}
                                              <small className="muted">
                                                {fmt(sub.created)}
                                              </small>
                                              <Button
                                                size="sm"
                                                variant="ghost"
                                                onClick={() =>
                                                  setOpenSub(
                                                    openSub === sub.id
                                                      ? ''
                                                      : sub.id,
                                                  )
                                                }
                                              >
                                                <span className="inline-flex items-center gap-1">
                                                  {openSub === sub.id ? (
                                                    <ChevronDown size={13} />
                                                  ) : (
                                                    <ChevronRight size={13} />
                                                  )}
                                                  {openSub === sub.id
                                                    ? '收起详情'
                                                    : '查看详情'}
                                                </span>
                                              </Button>
                                            </div>
                                            {openSub === sub.id && (
                                              <div className="sub-nested">
                                                {subDetail(sub)}
                                              </div>
                                            )}
                                          </Fragment>
                                        ))}
                                      </div>
                                    </TableCell>
                                  </TableRow>
                                )}
                              </Fragment>
                            );
                          })}
                        </TableBody>
                      </Table>
                    )}
                  </>
                ) : !s.submissions?.length ? (
                  <Empty
                    title="还没有提交记录"
                    body="小组上传作业成果后，核验进度和分项反馈会出现在这里。"
                  >
                    <Button variant="outline" onClick={() => go('courses')}>
                      查看实验任务
                    </Button>
                  </Empty>
                ) : (
                  reportExps.map((e: Any) => {
                    const subs = (s.submissions || []).filter(
                      (x: Any) => x.experimentId === e.id,
                    );
                    if (!subs.length) return null;
                    return (
                      <section key={e.id} className="report-group">
                        <h2 className="report-group-title">{e.title}</h2>
                        <div className="report-list">
                          {subs.map((sub: Any) => (
                            <section className="panel report-card" key={sub.id}>
                              <div className="section-heading">
                                <div>
                                  <div className="button-row">
                                    <span className="tag">
                                      第 {sub.ordinal} 次
                                      {sub.mode === 'scan' ? '巡检' : '提交'}
                                      {sub.superseded ? ' · 已被替代' : ''}
                                    </span>
                                    {sub.isBest && (
                                      <span className="tag green">最佳成绩</span>
                                    )}
                                    <Status value={sub.status} />
                                  </div>
                                  <p className="muted">
                                    {sub.teamName || sub.members[0]?.name}
                                  </p>
                                </div>
                                <div className="score">
                                  {sub.report
                                    ? sub.report.total
                                    : sub.reviewPending
                                      ? '待发布'
                                      : '—'}
                                  <small>
                                    /{' '}
                                    {draft.experiments
                                      .find((x: Any) => x.id === sub.experimentId)
                                      ?.rubric.reduce(
                                        (n: number, r: Any) => n + r.max,
                                        0,
                                      ) || 100}
                                  </small>
                                </div>
                              </div>
                              {subDetail(sub)}
                            </section>
                          ))}
                        </div>
                      </section>
                    );
                  })
                )}
                                {s.appeals?.length > 0 && (
                  <section className="panel data-panel">
                    <h2>申诉与复核记录</h2>
                    {s.appeals.map((a: Any) => (
                      <div className="appeal-row" key={a.id}>
                        <Status value={a.status} />
                        <div>
                          {teacher && (
                            <p className="muted">
                              {a.userName}
                              {a.userStudentNo ? `（${a.userStudentNo}）` : ''}{' '}
                              申诉 ·{' '}
                              {draft.experiments.find(
                                (e: Any) => e.id === a.experimentId,
                              )?.title || a.experimentId}
                              {' '}第 {a.ordinal} 次 ·{' '}
                              {a.teamName || '个人提交'}
                            </p>
                          )}
                          <p>{a.content}</p>
                          {a.resolution && (
                            <small>处理意见:{a.resolution}</small>
                          )}
                        </div>
                        {teacher && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setReportExp(a.experimentId);
                              setBestOnly(false);
                              setOpenSub('');
                            }}
                          >
                            查看原始作业
                          </Button>
                        )}
                        {teacher && a.status === 'open' && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              open('review', {
                                sub: s.submissions.find(
                                  (x: Any) => x.id === a.submissionId,
                                ),
                                appealId: a.id,
                              })
                            }
                          >
                            处理
                          </Button>
                        )}
                      </div>
                    ))}
                  </section>
                )}
              </>
            ))}
          {view === 'settings' &&
            (admin ? (
              <div className="settings-grid">
                <section className="panel settings-card">
                  <div className="agent-symbol">
                    <Sparkles size={23} />
                  </div>
                  <h2>小课的运行引擎（Pi）</h2>
                  <p>
                    服务器启动时会自动在本机 PATH 中查找并验证
                    Pi，无需再手动配置连接器。找不到时会显示未连接；找到但不可用（如未配置
                    provider）会显示具体原因。
                  </p>
                  <Status
                    value={
                      s.health?.online && s.health?.acp ? 'complete' : 'queued'
                    }
                  />
                  <div className="pi-config">
                    <div className="account-row">
                      <strong>运行方式</strong>
                      <span>
                        {s.health?.piMode === 'local'
                          ? '本机直连：服务器进程内直接执行评分与对话任务，无需连接器'
                          : '连接器模式：由独立连接器进程轮询执行（Cloudflare Sites 部署）'}
                      </span>
                    </div>
                    {s.health?.piMode === 'local' && (
                      <>
                        <div className="account-row">
                          <strong>并发数</strong>
                          <Select
                            value={String(s.health?.piConcurrency || 1)}
                            onValueChange={(v) =>
                              act(async () => {
                                await call('pi-concurrency', {
                                  count: Number(v),
                                });
                                setNotice(
                                  '评分并发已更新：扩容立即生效，缩容等当前任务完成后收回',
                                );
                              })
                            }
                          >
                            <SelectTrigger className="w-[100px]">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                                <SelectItem key={n} value={String(n)}>
                                  {n} 个任务
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                        <div className="account-row">
                          <strong>Pi 程序</strong>
                          <span>
                            <code>{s.health?.piCommand || '未找到'}</code>
                          </span>
                        </div>
                        <div className="account-row">
                          <strong>模型</strong>
                          <span>
                            {s.health?.piProvider ? (
                              <code>
                                {s.health.piProvider} /{' '}
                                {s.health.piModel || '默认'}
                              </code>
                            ) : (
                              'Pi 默认配置'
                            )}
                          </span>
                        </div>
                        <PiModelPicker
                          models={s.health?.piModels || []}
                          catalog={s.health?.piCatalog || []}
                          current={s.health?.piModel || ''}
                          onApply={(m) =>
                            act(async () => {
                              await call('pi-model', { model: m });
                              setNotice(
                                '模型已保存，小课正在用新模型重新探测，通过后立即生效（provider 保持不变）',
                              );
                            })
                          }
                        />
                        <small className="muted">
                          下拉列出最近用过的模型，也可以直接输入新名称。应用后约
                          1 分钟内完成探测切换；provider 保持不变。
                        </small>
                      </>
                    )}
                  </div>
                  {s.health?.acpError && (
                    <div className="feedback error">{s.health.acpError}</div>
                  )}
                  {s.health &&
                    !s.health.acp &&
                    !s.health.acpError &&
                    s.health.acpFound === false && (
                      <div className="feedback">
                        未在本机 PATH 找到 pi，请先安装
                        Pi；安装后服务器会在一分钟内自动识别。
                      </div>
                    )}
                  <p className="muted">
                    仅 Cloudflare Sites
                    部署需要配置连接器；自托管服务器会自动发现本机 Pi。
                  </p>
                  <div className="button-row">
                    <Button onClick={() => open('pair')}>
                      <Plus size={15} />
                      生成连接凭据
                    </Button>
                    <a
                      className="file-link"
                      href="/course-loop-connector.zip"
                      download
                    >
                      <Download size={14} />
                      下载连接器
                    </a>
                    <a
                      className="file-link"
                      href="/connector-guide.txt"
                      download
                    >
                      <Download size={14} />
                      连接说明
                    </a>
                  </div>
                  {token && (
                    <div className="token-box">
                      <strong>仅在本页显示，请保存到连接器配置</strong>
                      <code>{token}</code>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => cp(token)}
                      >
                        复制凭据
                      </Button>
                    </div>
                  )}
                  <div className="notice">
                    <ShieldCheck size={16} />
                    <span>
                      每个评分任务使用独立目录。学生代码应在你配置的隔离环境运行。
                    </span>
                  </div>
                </section>
                <section className="panel settings-card">
                  <div className="agent-symbol">
                    <Mail size={23} />
                  </div>
                  <h2>邮箱注册与邀请</h2>
                  <p>
                    服务器通过配置的 SMTP 服务发送登录验证码和 Team
                    邀请。未配置时，网站会明确提示，验证码不会假装已发送。
                  </p>
                  <Status
                    value={
                      s.health?.online && s.health?.mail ? 'complete' : 'queued'
                    }
                  />
                  {s.health?.mailError && (
                    <div className="feedback error">{s.health.mailError}</div>
                  )}
                  <p className="muted">
                    教师注册时自选身份；课程管理员由部署时配置的管理员邮箱决定。
                  </p>
                </section>
                <section className="panel data-panel">
                  <h2>小课工作日志</h2>
                  {!logData.items.length ? (
                    <p className="muted py-4">
                      还没有任务记录。与小课对话或学生提交作业后，任务会出现在这里。
                    </p>
                  ) : (
                    <>
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>时间</TableHead>
                            <TableHead>任务</TableHead>
                            <TableHead>状态</TableHead>
                            <TableHead>耗时</TableHead>
                            <TableHead>说明</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {logData.items.map((j: Any) => (
                            <TableRow key={j.id}>
                              <TableCell>{fmt(j.created)}</TableCell>
                              <TableCell>
                                {jobKindNames[j.kind] || j.kind}
                              </TableCell>
                              <TableCell>
                                <Status value={j.status} />
                              </TableCell>
                              <TableCell>
                                {j.finished
                                  ? Math.max(
                                      1,
                                      Math.round(
                                        (j.finished - j.created) / 1000,
                                      ),
                                    ) + ' 秒'
                                  : '—'}
                              </TableCell>
                              <TableCell className="muted">
                                {j.error
                                  ? j.error.slice(0, 80)
                                  : j.attempts > 1
                                    ? `第 ${j.attempts} 次尝试`
                                    : ''}
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                      <div className="log-pager">
                        <span className="muted">
                          共 {logData.total} 条 · 第 {logData.page} /{' '}
                          {Math.max(
                            1,
                            Math.ceil(logData.total / logData.pageSize),
                          )}{' '}
                          页
                        </span>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={logData.page <= 1}
                          onClick={() => setLogPage((p) => p - 1)}
                        >
                          上一页
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={
                            logData.page >=
                            Math.ceil(logData.total / logData.pageSize)
                          }
                          onClick={() => setLogPage((p) => p + 1)}
                        >
                          下一页
                        </Button>
                      </div>
                    </>
                  )}
                </section>
              </div>
            ) : teacher ? (
              !cls ? (
                noClass
              ) : (
                <div className="settings-grid">
                  <section className="panel settings-card">
                    <div className="agent-symbol">
                      <GraduationCap size={23} />
                    </div>
                    <h2>{cls.name}</h2>
                    <p>
                      {cls.courseTitle} · {cls.term}
                    </p>
                    <Button
                      variant="outline"
                      onClick={() => cp(cls.joinCode)}
                    >
                      <Copy size={15} />
                      课堂邀请码：{cls.joinCode}
                    </Button>
                    <dl className="settings-facts">
                      <div>
                        <dt>小组规模</dt>
                        <dd>
                          最多 {cls.maxSize} 人 · 每实验最多提交 3
                          次（补交计入），取最高分计成绩
                        </dd>
                      </div>
                      <div>
                        <dt>提交截止</dt>
                        <dd>{deadlineLabel(cls)}</dd>
                      </div>
                      <div>
                        <dt>自动发布</dt>
                        <dd>
                          {cls.autoPublish ? '已启用' : '关闭，待校准后启用'}
                        </dd>
                      </div>
                      <div>
                        <dt>项目巡检</dt>
                        <dd>
                          {repoExps.length ? (
                            <>
                              {repoExps.map((e: Any) => {
                                const scans = (s.submissions || []).filter(
                                  (x: Any) =>
                                    x.mode === 'scan' && x.experimentId === e.id,
                                );
                                const last = scans.length
                                  ? Math.max(
                                      ...scans.map((x: Any) => x.created || 0),
                                    )
                                  : 0;
                                return (
                                  <div key={e.id}>
                                    {e.title}：
                                    {last ? (
                                      <>
                                        上次巡检 {fmt(last)}（{scans.length} 条记录）
                                      </>
                                    ) : (
                                      <span className="muted">尚未巡检</span>
                                    )}
                                  </div>
                                );
                              })}
                              <div className="muted">
                                手工触发；成绩取最近一次巡检，不占提交次数
                              </div>
                            </>
                          ) : (
                            <span className="muted">
                              课程没有巡检类实验
                            </span>
                          )}
                        </dd>
                      </div>
                      <div>
                        <dt>补交窗口</dt>
                        <dd>
                          {classMakeup ? (
                            <>
                              {fmt(classMakeup.start)} –{' '}
                              {fmt(classMakeup.end)} · 扣{' '}
                              {classMakeup.discount}%
                              {makeupInherited && (
                                <span className="muted">（主课堂统一）</span>
                              )}
                            </>
                          ) : (
                            <span className="muted">未设置</span>
                          )}
                        </dd>
                      </div>
                    </dl>
                    <div className="settings-actions">
                      <Button
                        variant="outline"
                        onClick={() => {
                          open('settings');
                          setForm({
                            maxSize: cls.maxSize,
                            deadline: cls.deadline
                              ? new Date(
                                  cls.deadline -
                                    new Date().getTimezoneOffset() * 60000,
                                )
                                  .toISOString()
                                  .slice(0, 16)
                              : '',
                            autoPublish: !!cls.autoPublish,
                          });
                        }}
                      >
                        修改课堂规则
                      </Button>
                      <Button
                        variant="outline"
                        onClick={() => {
                          // open() 会重置 form，必须先把弹窗打开再回填，否则字段会被清空
                          open('makeup');
                          setForm({
                            start: classMakeup
                              ? localInput(classMakeup.start)
                              : '',
                            end: classMakeup ? localInput(classMakeup.end) : '',
                            discount: classMakeup
                              ? String(classMakeup.discount)
                              : '',
                          });
                        }}
                      >
                        补交设置
                      </Button>
                      <Button
                        variant="outline"
                        onClick={() => {
                          open('makeupSubmit');
                          setForm({
                            studentId: '',
                            experimentId: '',
                            note: '',
                            studentQ: '',
                            expQ: '',
                          });
                          setMakeupFiles([]);
                        }}
                      >
                        手工补交
                      </Button>
                      <Button
                        variant="outline"
                        disabled={!repoExps.length}
                        onClick={() => {
                          open('repoCheck');
                          setForm({
                            experimentId: repoExps[0]?.id || '',
                            expQ: '',
                            teamId: '',
                            teamQ: '',
                          });
                        }}
                      >
                        项目巡检（手工）
                      </Button>
                      <Button
                        variant="outline"
                        onClick={() => {
                          open('rebindClass');
                          setForm({ courseId: cls?.courseId || '', courseQ: '' });
                        }}
                      >
                        更换课程
                      </Button>
                      <Button
                        variant="outline"
                        onClick={() => open('delClass')}
                      >
                        删除课堂
                      </Button>
                    </div>
                  </section>
                </div>
              )
            ) : (
              <Empty title="课堂设置" body="请使用教师邮箱登录。">
                <Button onClick={() => open('login')}>邮箱登录</Button>
              </Empty>
            ))}
          {!loaded && (
            <p className="muted" role="status">
              正在连接工作空间…
            </p>
          )}
          <footer className="workspace-footer">
            <span>先定义标准，再验证成果。</span>
            <span>即时反馈 / 可追溯评分 / 最高分计成绩</span>
          </footer>
        </main>
      </SidebarInset>
      <Dialog
        open={!!modal}
        onOpenChange={(v) => {
          if (!v && !busy && modal?.type !== 'profile') setModal(null);
        }}
      >
        <DialogContent className="app-dialog">
          <DialogHeader>
            <DialogTitle>
              {
                (
                  {
                    login: '邮箱登录 / 注册',
                    profile: '完善个人信息',
                    newCourse: '新建课程',
                    delCourse: '删除课程',
                    transfer: '移交课程负责人',
                    makeup: '课堂补交设置',
                    makeupSubmit: '手工补交（教师代交）',
                    repoCheck: '项目巡检（手工触发）',
                    delFile: '删除课程素材',
                    newClass: '开设课堂',
                    join: '加入课堂',
                    createTeam: '创建 Team',
                    renameTeam: '修改 Team 名称',
                    invite: '邀请同学加入',
                    teamConfirm: '确认成员变更',
                    publish: '确认发布课程',
                    formal: '确认提交作业',
                    retryAll: '一键重试失败作业',
                    regrade: '重新评估这份作业',
                    appeal: '对评分提出申诉',
                    review: '复核与成绩发布',
                    pair: '生成连接器凭据',
                    settings: '课堂规则',
                    rebindClass: '更换课堂所属课程',
                    delClass: '删除课堂',
                    repo: 'GitHub 仓库地址',
                    feedback: '提改进意见',
                  } as Any
                )[modal?.type]
              }
            </DialogTitle>
            <DialogDescription>
              {modal?.type === 'login'
                ? '使用你的邮箱获取验证码，首次登录验证后补充身份信息。'
                : modal?.type === 'profile'
                  ? '首次登录请补充你的身份信息，之后使用邮箱验证码即可直接登录。'
                  : modal?.type === 'formal'
                    ? detailIndividual
                      ? '本次将以你本人名义固定提交文件和评分规则，提交后立即评分。原版本不会被覆盖。'
                      : '本次将固定提交文件、评分规则和当前小组成员，提交后立即评分。原版本不会被覆盖。'
                    : modal?.type === 'publish'
                      ? '学生将看到以下草案版本。之后的修改进入新版本，不改变历史提交依据。'
                      : modal?.type === 'newClass'
                        ? '开设后生成课堂邀请码，学生凭码加入。'
                        : modal?.type === 'join'
                          ? '输入教师分享的课堂邀请码，加入后即可进行实验。'
                          : modal?.type === 'feedback'
                            ? '使用中遇到的问题或改进建议都会记录，课程负责人会定期查阅。'
                            : modal?.type === 'repoCheck'
                              ? '手工触发一次，小课读取整个仓库的提交历史并评分。'
                              : '提交前请核对内容。'}
            </DialogDescription>
          </DialogHeader>
          {error && (
            <p className="dialog-error" role="alert">
              {error}
            </p>
          )}
          {modal?.type === 'login' && (
            <>
              <label>
                邮箱
                <Input
                  autoComplete="email"
                  type="email"
                  value={form.email || ''}
                  onChange={(e) => field('email', e.target.value)}
                />
              </label>
              <label>
                验证码
                <div className="button-row">
                  <Input
                    autoComplete="one-time-code"
                    inputMode="numeric"
                    maxLength={6}
                    value={form.code || ''}
                    onChange={(e) => field('code', e.target.value)}
                  />
                  <Button
                    variant="outline"
                    disabled={busy}
                    onClick={() =>
                      act(async () => {
                        const r = await call('auth/request', {
                          email: form.email,
                        });
                        setNotice(r.message);
                      })
                    }
                  >
                    获取验证码
                  </Button>
                </div>
              </label>
              {s.local && (
                <p className="muted">
                  当前为本地开发环境，验证码固定为{' '}
                  <strong className="dev-code">{s.devCode || '未配置'}</strong>
                  ，直接输入即可登录。
                </p>
              )}
              <Button
                disabled={busy}
                onClick={() =>
                  act(async () => {
                    const r = await call('auth/verify', {
                      email: form.email,
                      code: form.code,
                    });
                    setSelected('');
                    if (r.user.role === 'pending') {
                      open('profile');
                      setNotice('验证成功，请完善身份信息');
                    } else {
                      setModal(null);
                      setView(defaultView[r.user.role] || 'courses');
                      setNotice('登录成功');
                    }
                  })
                }
              >
                验证并进入
              </Button>
            </>
          )}
          {modal?.type === 'profile' && (
            <>
              <label>
                身份
                <Select
                  value={form.role || 'student'}
                  onValueChange={(v) => field('role', String(v))}
                >
                  <SelectTrigger>
                    <SelectValue>
                      {(v: string) => (v === 'teacher' ? '教师' : '学生')}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="student">学生</SelectItem>
                    <SelectItem value="teacher">教师</SelectItem>
                  </SelectContent>
                </Select>
              </label>
              <label>
                姓名
                <Input
                  value={form.name || ''}
                  onChange={(e) => field('name', e.target.value)}
                />
              </label>
              {(form.role || 'student') === 'student' && (
                <label>
                  学号
                  <Input
                    value={form.studentNo || ''}
                    onChange={(e) => field('studentNo', e.target.value)}
                  />
                </label>
              )}
              <Button
                disabled={busy}
                onClick={() =>
                  act(async () => {
                    const r = await call('auth/profile', {
                      role: form.role || 'student',
                      name: form.name,
                      studentNo:
                        (form.role || 'student') === 'student'
                          ? form.studentNo
                          : '',
                    });
                    setModal(null);
                    setSelected('');
                    setView(defaultView[r.user.role] || 'courses');
                    setNotice('信息已保存');
                  })
                }
              >
                保存并进入
              </Button>
            </>
          )}
          {modal?.type === 'newCourse' && (
            <>
              <label>
                课程名称
                <Input
                  placeholder="例如：新生实践"
                  value={form.title || ''}
                  onChange={(e) => field('title', e.target.value)}
                />
              </label>
              <label>
                学期
                <Input
                  placeholder="例如：2027 春季学期"
                  value={form.term || ''}
                  onChange={(e) => field('term', e.target.value)}
                />
              </label>
              <label>
                初始内容
                <Select
                  value={form.source || 'blank'}
                  onValueChange={(v) => field('source', String(v))}
                >
                  <SelectTrigger>
                    <SelectValue>
                      {(v: string) =>
                        v === 'copy'
                          ? '复制当前课程的实验内容'
                          : '空白起步（与小课对话生成）'
                      }
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="blank">
                      空白起步（与小课对话生成）
                    </SelectItem>
                    {course && (
                      <SelectItem value="copy">
                        复制当前课程的实验内容
                      </SelectItem>
                    )}
                  </SelectContent>
                </Select>
              </label>
              <p className="muted">
                空白起步的课程没有实验内容，上传教学文档后与小课对话生成；发布前需完善实验与评分项。
              </p>
              <Button
                disabled={busy}
                onClick={() =>
                  act(async () => {
                    const r = await call('courses', {
                      source: form.source || 'blank',
                      copyId: form.source === 'copy' ? course?.id : undefined,
                      title: form.title || undefined,
                      term: form.term || undefined,
                    });
                    chooseCourse(r.id);
                    setModal(null);
                    setView('studio');
                  })
                }
              >
                创建课程
              </Button>
            </>
          )}
          {modal?.type === 'newClass' && (
            <>
              <label>
                选择课程
                <Select
                  value={form.courseId || ''}
                  onValueChange={(v) => field('courseId', String(v))}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="选择一门课程">
                      {(v: string) => {
                        const c = s.courses?.find((x: Any) => x.id === v);
                        return c
                          ? `${c.title} · ${c.term} · ${c.managed === false ? '非本人负责' : '我负责'}`
                          : '选择一门课程';
                      }}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {s.courses?.map((c: Any) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.title} · {c.term} ·{' '}
                        {c.managed === false ? '非本人负责' : '我负责'} ·{' '}
                        {c.publishedId ? '已发布' : '未发布'}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </label>
              <label>
                课堂名称
                <Input
                  placeholder="例如：软工 3 班"
                  value={form.name || ''}
                  onChange={(e) => field('name', e.target.value)}
                />
              </label>
              <Button
                disabled={busy || !form.courseId}
                onClick={() =>
                  act(async () => {
                    const r = await call('classes', {
                      courseId: form.courseId,
                      name: form.name || undefined,
                    });
                    setSelected(r.id);
                    setModal(null);
                    setNotice(`课堂已开设，课堂邀请码：${r.joinCode}`);
                  })
                }
              >
                开设课堂
              </Button>
            </>
          )}
          {modal?.type === 'join' && (
            <>
              <label>
                课堂邀请码
                <Input
                  value={form.code || ''}
                  onChange={(e) => field('code', e.target.value)}
                />
              </label>
              <Button
                disabled={busy}
                onClick={() =>
                  act(async () => {
                    const r = await call('join', { code: form.code });
                    setSelected(r.id);
                    setModal(null);
                    setView('courses');
                  })
                }
              >
                加入课堂
              </Button>
            </>
          )}
          {modal?.type === 'createTeam' && (
            <>
              <label>
                Team 名称
                <Input
                  placeholder="给你们的小组起个名字"
                  value={form.name || ''}
                  onChange={(e) => field('name', e.target.value)}
                />
              </label>
              <Button
                disabled={busy}
                onClick={() =>
                  mutation('teams', { classId: s.selected, name: form.name })
                }
              >
                创建并担任组长
              </Button>
            </>
          )}
          {modal?.type === 'renameTeam' && (
            <>
              <label>
                Team 名称
                <Input
                  placeholder="给你们的小组起个名字"
                  value={form.name ?? modal.name ?? ''}
                  onChange={(e) => field('name', e.target.value)}
                />
              </label>
              <p className="muted">
                历史提交记录中的成员与小组快照不受影响。
              </p>
              <Button
                disabled={busy}
                onClick={() =>
                  mutation(
                    'team-action',
                    {
                      teamId: modal.teamId,
                      action: 'rename',
                      name: form.name ?? modal.name,
                    },
                    '小组名称已修改',
                  )
                }
              >
                保存名称
              </Button>
            </>
          )}
          {modal?.type === 'invite' && (
            <>
              <label>
                同学的邮箱
                <Input
                  type="email"
                  value={form.email || ''}
                  onChange={(e) => field('email', e.target.value)}
                />
              </label>
              <p className="muted">
                对方接受后才会加入。未注册同学可以使用此邮箱注册后接受邀请。
              </p>
              <Button
                disabled={busy}
                onClick={() =>
                  mutation(
                    'invite',
                    { teamId: modal.teamId, email: form.email },
                    '邀请已创建，对方可在网站接受；邮件按连接状态投递。',
                  )
                }
              >
                发出邀请
              </Button>
            </>
          )}
          {modal?.type === 'teamConfirm' && (
            <>
              <p>{modal.label}？历史提交的成员快照不会改变。</p>
              <Button
                disabled={busy}
                onClick={() => mutation('team-action', modal)}
              >
                确认变更
              </Button>
            </>
          )}
          {modal?.type === 'repo' && (
            <>
              <p className="muted">
                提交核验时会参考该仓库。留空保存可清除已设置的仓库地址。
              </p>
              <label>
                仓库地址
                <Input
                  placeholder="https://github.com/owner/repo"
                  value={form.repo || ''}
                  onChange={(e) => field('repo', e.target.value)}
                />
              </label>
              <Button
                disabled={busy}
                onClick={() =>
                  mutation(
                    'team-repo',
                    { teamId: modal.teamId, repo: form.repo || '' },
                    '仓库地址已保存',
                  )
                }
              >
                保存
              </Button>
            </>
          )}
          {modal?.type === 'delCourse' && (
            <>
              <p>
                将删除 <strong>{modal.title}</strong>（{modal.term}
                ）及其草案、发布记录和课程素材，不可恢复。
              </p>
              <p className="muted">
                若已有老师基于这门课开设课堂，系统会拒绝删除。
              </p>
              <Button
                disabled={busy}
                onClick={() =>
                  act(async () => {
                    await call('course-delete', { courseId: modal.courseId });
                    if (s.selected === modal.courseId) setSelected('');
                    if (courseSel === modal.courseId) setCourseSel('');
                    setModal(null);
                    setNotice('课程已删除');
                  })
                }
              >
                确认删除
              </Button>
            </>
          )}
          {modal?.type === 'transfer' && (
            <>
              <p>
                将课程 <strong>{modal.title}</strong>{' '}
                的负责人移交给另一位教师。移交后，对方可以编辑实验、发布、删除课程与管理素材；你将失去该课程的管理权限。
              </p>
              <label>
                接收教师的邮箱
                <Input
                  placeholder="teacher@example.edu.cn"
                  value={form.email || ''}
                  onChange={(e) => field('email', e.target.value)}
                />
              </label>
              <p className="muted">对方必须已注册为教师账号。</p>
              <Button
                disabled={busy || !form.email}
                onClick={() =>
                  act(async () => {
                    await call('course-transfer', {
                      courseId: modal.courseId,
                      email: form.email,
                    });
                    setModal(null);
                    setForm({});
                    setNotice('课程负责人已移交');
                  })
                }
              >
                确认移交
              </Button>
            </>
          )}
          {modal?.type === 'makeup' && (
            <>
              <p>
                为本课堂「<strong>{cls?.name || '当前课堂'}</strong>
                」设置补交窗口：课堂截止时间过后，学生仍可在窗口内提交本课堂的任意实验，成绩按折扣扣分。
              </p>
              <p className="muted">
                补交设置按课堂生效，只影响本课堂学生；补交计入每实验 3
                次提交的总上限，取最高分计成绩。
              </p>
              {makeupInherited && (
                <p className="muted">
                  当前沿用主课堂统一设置；保存后将为本课堂单独设置，优先于主课堂。
                </p>
              )}
              <label>
                补交开始时间
                <Input
                  type="datetime-local"
                  value={form.start || ''}
                  onChange={(e) => field('start', e.target.value)}
                />
              </label>
              <label>
                补交结束时间
                <Input
                  type="datetime-local"
                  value={form.end || ''}
                  onChange={(e) => field('end', e.target.value)}
                />
              </label>
              <label>
                扣分比例（%，1–90）
                <Input
                  type="number"
                  min={1}
                  max={90}
                  step={1}
                  placeholder="例如 10 表示扣 10%"
                  value={form.discount || ''}
                  onChange={(e) => field('discount', e.target.value)}
                />
              </label>
              <div className="button-row">
                <Button
                  disabled={busy || !cls}
                  onClick={() =>
                    act(async () => {
                      await call('makeup-set', {
                        classId: s.selected,
                        start: form.start
                          ? new Date(form.start).toISOString()
                          : undefined,
                        end: form.end
                          ? new Date(form.end).toISOString()
                          : undefined,
                        discount:
                          form.discount === ''
                            ? undefined
                            : Number(form.discount),
                      });
                      setModal(null);
                      setNotice('补交设置已保存');
                    })
                  }
                >
                  保存补交设置
                </Button>
                <Button
                  variant="outline"
                  disabled={busy || !cls}
                  onClick={() =>
                    act(async () => {
                      await call('makeup-set', { classId: s.selected });
                      setModal(null);
                      setNotice('已清除本课堂的补交设置');
                    })
                  }
                >
                  清除设置
                </Button>
              </div>
            </>
          )}
          {modal?.type === 'rebindClass' && (
            <>
              <p>
                把课堂「<strong>{cls?.name}</strong>」换到另一门课程下。课堂里的实验内容来自课程**已发布**的版本，换课后学生看到的实验随之变化。
              </p>
              <p className="muted">
                只能换到自己负责的课程；课堂里已有学生、小组、提交或文件时不允许更换（避免打乱教学记录），这种情况请新开一个课堂。课堂邀请码、小组上限、截止时间都会保留。
              </p>
              <label>
                目标课程
                <QuickPick
                  q={form.courseQ || ''}
                  onQuery={(v) => field('courseQ', v)}
                  items={(s.courses || [])
                    .filter(
                      (c: Any) =>
                        c.id !== cls?.courseId &&
                        (admin || c.managed !== false),
                    )
                    .map((c: Any) => ({
                      id: c.id,
                      search: `${c.title} ${c.term}`,
                      label: `${c.title} · ${c.term}`,
                      hint: c.publishedId
                        ? `已发布 · 草案 v${c.revision}`
                        : `未发布 · 草案 v${c.revision}（发布后课堂才会显示实验）`,
                    }))}
                  value={form.courseId || ''}
                  onPick={(it: Any) => {
                    field('courseId', it.id);
                    field('courseQ', '');
                  }}
                  placeholder="选择目标课程（可搜索）"
                  hint="可输入课程名/学期过滤"
                  empty="没有可换的课程"
                />
              </label>
              <div className="button-row">
                <Button
                  disabled={busy || !cls || !form.courseId || form.courseId === cls?.courseId}
                  onClick={() =>
                    act(async () => {
                      await call('class-rebind', {
                        classId: s.selected,
                        courseId: form.courseId,
                      });
                      setModal(null);
                      setNotice('课堂已更换课程，刷新后按新课程显示');
                    })
                  }
                >
                  确认更换
                </Button>
              </div>
            </>
          )}
          {modal?.type === 'delClass' && (
            <>
              <p>
                将删除课堂「<strong>{cls?.name}</strong>」及其课堂邀请码。学生将无法再用该邀请码加入。
              </p>
              <p className="muted">
                只有完全为空的课堂才能删除（没有学生、小组、提交或文件）。已有教学记录的课堂不能删除。
              </p>
              <div className="button-row">
                <Button
                  variant="outline"
                  disabled={busy || !cls}
                  onClick={() =>
                    act(async () => {
                      await call('class-delete', { classId: s.selected });
                      setSelected('');
                      setModal(null);
                      setView('classes');
                      setNotice('课堂已删除');
                    })
                  }
                >
                  确认删除课堂
                </Button>
              </div>
            </>
          )}
          {modal?.type === 'repoCheck' && (
            <>
              <p className="muted">
                评估整个仓库的提交历史；成绩取最近一次巡检。
              </p>
              <label>
                实验
                <QuickPick
                  q={form.expQ || ''}
                  onQuery={(v) => field('expQ', v)}
                  items={repoExps.map((e: Any) => ({
                    id: e.id,
                    search: `${e.title} ${e.id}`,
                    label: e.title,
                    hint: `GitHub 巡检 · ${e.id}`,
                  }))}
                  value={form.experimentId || ''}
                  onPick={(it: Any) => {
                    field('experimentId', it.id);
                    field('expQ', '');
                  }}
                  placeholder="选择巡检实验"
                  hint="可输入实验名过滤"
                  empty="课程里没有巡检类实验"
                />
              </label>
              <label>
                小组
                <QuickPick
                  q={form.teamQ || ''}
                  onQuery={(v) => field('teamQ', v)}
                  items={repoTeamPicks}
                  value={form.teamId || ''}
                  onPick={(it: Any) => {
                    field('teamId', it.id);
                    field('teamQ', '');
                  }}
                  placeholder="全部小组（可搜索组名/仓库）"
                  hint="可输入组名/仓库地址过滤"
                  empty="本课堂没有小组填写 GitHub 仓库地址"
                />
              </label>
              <div className="button-row">
                <Button
                  disabled={busy || !cls || !form.experimentId}
                  onClick={() =>
                    act(async () => {
                      const r = await call('repo-scan-now', {
                        classId: s.selected,
                        experimentId: form.experimentId,
                        teamId: form.teamId || undefined,
                      });
                      setModal(null);
                      const failed: string[] = r.failed || [];
                      setNotice(
                        r.scanned
                          ? `已发起巡检：${r.scanned} 个小组任务已排队，评分完成后自动发布${
                              r.skipped ? `（${r.skipped} 个正在评分中，已跳过）` : ''
                            }${failed.length ? `；失败 ${failed.length}：${failed[0]}` : ''}`
                          : failed.length
                            ? `巡检失败：${failed[0]}`
                            : r.skipped
                              ? `${r.skipped} 个小组正在评分中，稍后再触发即可`
                              : '本课堂还没有小组填写 GitHub 仓库地址：请学生先在「我的 Team」填写仓库，再回来巡检',
                      );
                    })
                  }
                >
                  开始巡检
                </Button>
              </div>
              <p className="muted">
                每组消耗一次模型额度（已填仓库 {repoTeamPicks.length - 1} 组，评分中的跳过）。
              </p>
            </>
          )}
          {modal?.type === 'makeupSubmit' && (
            <>
              <p>
                以教师身份替指定学生补交指定实验的作业。成绩按折扣{' '}
                <strong>20%</strong> 计算（原始得分 × 0.8），提交后立即评分并按折扣发布。
              </p>
              <p className="muted">
                与学生自助补交窗口无关，任何时间都可用；计入该实验 3
                次提交上限，最终成绩仍取最高分。小组判分的实验会以该学生所在小组的名义提交。
              </p>
              <label>
                学生
                <QuickPick
                  q={form.studentQ || ''}
                  onQuery={(v) => field('studentQ', v)}
                  items={studentPicks}
                  value={form.studentId || ''}
                  onPick={(it: Any) => {
                    field('studentId', it.id);
                    field('studentQ', '');
                  }}
                  placeholder="选择学生（姓名 / 学号 / 邮箱）"
                  hint="可输入姓名/学号/邮箱过滤"
                  empty="没有匹配的学生"
                />
              </label>
              <label>
                实验
                <QuickPick
                  q={form.expQ || ''}
                  onQuery={(v) => field('expQ', v)}
                  items={expPicks}
                  value={form.experimentId || ''}
                  onPick={(it: Any) => {
                    field('experimentId', it.id);
                    field('expQ', '');
                  }}
                  placeholder="选择实验（名称 / 编号）"
                  hint="可输入实验名或编号过滤"
                  empty="没有匹配的实验"
                />
              </label>
              <label>
                作业文件（单个不超过 5 MB）
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() => makeupRef.current?.click()}
                >
                  <Paperclip size={15} />
                  选择文件
                </Button>
                <NativeFileInput
                  inputRef={makeupRef}
                  onPick={(f: FileList) => uploadMakeup(f)}
                  accept=".md,.markdown,.txt,.docx,.pdf,.zip,.json,.jsonl,.csv,.py,.png,.jpg,.jpeg,.mp4"
                />
                <div className="attachment-list">
                  {makeupFiles.map((f: Any) => (
                    <span key={f.id}>
                      {f.name}
                      <button
                        aria-label="移除文件"
                        onClick={() =>
                          setMakeupFiles((a) =>
                            a.filter((x: Any) => x.id !== f.id),
                          )
                        }
                      >
                        <X size={12} />
                      </button>
                    </span>
                  ))}
                </div>
              </label>
              <label>
                说明（可选）
                <textarea
                  className="text-area"
                  placeholder="例如：学生因病缺交，已核对纸质稿后由教师代交"
                  value={form.note || ''}
                  onChange={(e) => field('note', e.target.value)}
                />
              </label>
              <div className="button-row">
                <Button
                  disabled={
                    busy ||
                    !cls ||
                    !form.studentId ||
                    !form.experimentId ||
                    !makeupFiles.length
                  }
                  onClick={() =>
                    act(async () => {
                      const r = await call('makeup-submit', {
                        classId: s.selected,
                        studentId: form.studentId,
                        experimentId: form.experimentId,
                        fileIds: makeupFiles.map((f: Any) => f.id),
                        note: form.note || '',
                      });
                      setModal(null);
                      setMakeupFiles([]);
                      setNotice(
                        `已代交（第 ${r.ordinal} 次，折扣 ${r.discount}%），评分完成后按折扣发布`,
                      );
                    })
                  }
                >
                  确认补交
                </Button>
                <span className="muted">
                  折扣固定 20%，提交后不可撤回；评分完成前可在成绩列表中看到进度。
                </span>
              </div>
            </>
          )}
          {modal?.type === 'delFile' && (
            <>
              <p>
                将删除课程素材 <strong>{modal.name}</strong>
                ，下载链接将失效，不可恢复。
              </p>
              <p className="muted">
                小组与提交里的作业文件属于教学记录，不在此处删除。
              </p>
              <Button
                disabled={busy}
                onClick={() =>
                  mutation('file-delete', { id: modal.fileId }, '文件已删除')
                }
              >
                确认删除
              </Button>
            </>
          )}
          {modal?.type === 'publish' && (
            <>
              <div className="questions">
                <strong>本次变更</strong>
                {changes.map((name: string) => (
                  <p key={name}>{name}</p>
                ))}
                <p>已发布的历史版本和提交不受影响。</p>
              </div>
              <p>
                <strong>{draft.title}</strong> · v{course?.revision}
              </p>
              <ul className="publish-list">
                {!s.release && (
                  <p className="muted">
                    这门课程还没有发布过：发布的是「课程工作台」里的最新草案（v
                    {course?.revision ?? '?'}）。
                  </p>
                )}
                {publishExps.map((e: Any) => (
                  <li key={e.id}>
                    <Check size={15} />
                    {e.title}
                    <span>
                      {e.grading === 'none'
                        ? '不计分'
                        : `${e.rubric.reduce((n: number, r: Any) => n + r.max, 0)} 分`}
                    </span>
                  </li>
                ))}
              </ul>
              {draftIssues.length > 0 && (
                <>
                  <p className="dialog-error">
                    还有 {draftIssues.length} 项待确认，清空后才能发布：
                  </p>
                  <ul className="issue-list">
                    {draftIssues.map((it: Any, i: number) => (
                      <li key={i}>
                        <strong>{it.where}</strong>：{it.q}
                      </li>
                    ))}
                  </ul>
                  <div className="button-row">
                    <Button
                      variant="outline"
                      onClick={() => {
                        setModal(null);
                        go('studio');
                      }}
                    >
                      去课程工作台补充
                    </Button>
                  </div>
                </>
              )}
              <Button
                disabled={busy || draftIssues.length > 0}
                onClick={() =>
                  mutation(
                    'publish',
                    { courseId: course?.id, revision: course.revision },
                    '课程已发布，课堂可开始实验',
                  )
                }
              >
                确认发布这个版本
              </Button>
            </>
          )}
          {modal?.type === 'formal' && (
            <>
              <p>
                {detail?.title} · {detailIndividual ? s.user?.name : team?.name}
              </p>
              <p className="muted">
                {detailIndividual
                  ? '将以你本人名义提交，按你的提交记录计算次数与成绩。'
                  : `成员：${team?.members.map((m: Any) => m.name).join('、')}`}
              </p>
              <ul>
                {attachments.map((f) => (
                  <li key={f.id}>{f.name}</li>
                ))}
              </ul>
              <Button
                disabled={busy}
                onClick={() =>
                  mutation(
                    'submit',
                    {
                      experimentId: detail.id,
                      fileIds: attachments.map((f) => f.id),
                      note: message,
                      siteUrl,
                    },
                    '提交成功！小课正在评分，状态见下方列表。',
                  )
                }
              >
                提交并评分
              </Button>
            </>
          )}
          {modal?.type === 'appeal' && (
            <>
              <textarea
                className="text-area"
                rows={7}
                aria-label="申诉理由"
                value={form.content || ''}
                onChange={(e) => field('content', e.target.value)}
                placeholder="指出评分项、具体证据及你认为需要复核的理由。"
              />
              <Button
                disabled={busy}
                onClick={() =>
                  mutation(modal.type, {
                    submissionId: modal.submissionId,
                    content: form.content,
                  })
                }
              >
                提交
              </Button>
            </>
          )}
          {modal?.type === 'review' && (
            <>
              <label>
                复核理由
                <textarea
                  className="text-area"
                  value={form.reason || ''}
                  onChange={(e) => field('reason', e.target.value)}
                />
              </label>
              {modal.sub?.report?.items.map((i: Any) => (
                <label className="score-edit" key={i.id}>
                  {draft.experiments.find(
                    (e: Any) => e.id === modal.sub.experimentId,
                  )
                    ?.rubric.find((r: Any) => r.id === i.id)?.title || i.id}
                  <Input
                    type="number"
                    step="0.5"
                    min="0"
                    value={form['score_' + i.id] ?? i.score}
                    onChange={(e) => field('score_' + i.id, e.target.value)}
                  />
                </label>
              ))}
              <p className="muted">
                调整将保留原始评分和本次理由；默认保留小课给出的证据。
              </p>
              <Button
                disabled={busy}
                onClick={() =>
                  mutation(
                    'grade-action',
                    {
                      submissionId: modal.sub.id,
                      appealId: modal.appealId,
                      reason: form.reason,
                      report: {
                        ...modal.sub.report,
                        items: modal.sub.report.items.map((i: Any) => ({
                          ...i,
                          score: Number(form['score_' + i.id] ?? i.score),
                        })),
                      },
                    },
                    '复核记录已保存，成绩已发布',
                  )
                }
              >
                保存并发布成绩
              </Button>
            </>
          )}
          {modal?.type === 'regrade' && (
            <>
              <p>
                将让小课按当前评分标准对这份提交重新评分。完成后会
                <strong>替换当前成绩</strong>（包括你在复核中手动调整的分数），
                并照常立即发布。
              </p>
              <p className="muted">
                如果只是想微调分数，使用「复核 / 调整」更合适。
              </p>
              <Button
                disabled={busy}
                onClick={() =>
                  mutation(
                    'grade-retry',
                    { submissionId: modal.submissionId },
                    '已发起重新评估，小课正在评分',
                  )
                }
              >
                发起重新评估
              </Button>
            </>
          )}
          {modal?.type === 'retryAll' && (
            <>
              <p>
                {modal.count > 0
                  ? `将把本课堂 ${modal.count} 份评分失败的作业重新提交给小课评分，按当前并发排队执行，完成后自动发布并替换原成绩。`
                  : '当前没有评分失败的作业，无需重试。'}
              </p>
              {modal.count > 0 && (
                <Button
                  disabled={busy}
                  onClick={() =>
                    mutation(
                      'grade-retry-all',
                      { classId: s.selected },
                      '失败的作业已重新提交，将在队列中依次评分',
                    )
                  }
                >
                  重试 {modal.count} 份
                </Button>
              )}
            </>
          )}
          {modal?.type === 'pair' && (
            <>
              <p>
                新凭据会使旧连接器凭据失效。模型账号和 SMTP
                密码只配置在你自己的连接器机器上。
              </p>
              <Button
                disabled={busy}
                onClick={() =>
                  act(async () => {
                    const r = await call('pair', {});
                    setToken(r.token);
                    setModal(null);
                  })
                }
              >
                生成新凭据
              </Button>
            </>
          )}
          {modal?.type === 'feedback' && (
            <>
              <textarea
                className="text-area"
                rows={6}
                aria-label="改进意见"
                value={form.content || ''}
                onChange={(e) => field('content', e.target.value)}
                placeholder="描述你遇到的问题或想改进的地方。"
              />
              <Button
                disabled={busy || !form.content?.trim()}
                onClick={() =>
                  mutation(
                    'feedback',
                    { content: form.content },
                    '意见已记录，课程负责人会查阅',
                  )
                }
              >
                提交意见
              </Button>
            </>
          )}
          {modal?.type === 'settings' && (
            <>
              <label>
                小组人数上限
                <Input
                  type="number"
                  min="1"
                  max="16"
                  value={form.maxSize || 4}
                  onChange={(e) => field('maxSize', e.target.value)}
                />
              </label>
              {cls.isPrimary || !cls.primaryDeadline ? (
                <label>
                  提交截止时间
                  <Input
                    type="datetime-local"
                    value={form.deadline || ''}
                    onChange={(e) => field('deadline', e.target.value)}
                  />
                </label>
              ) : (
                <p className="muted">
                  提交截止时间由主课堂「{cls.primaryName}
                  」统一设置：
                  {cls.primaryDeadline ? fmt(cls.primaryDeadline) : '未设置'}
                  ，本课堂自动继承。
                </p>
              )}
              <label className="switch-label">
                通过校准后自动发布正常成绩
                <Switch
                  checked={!!form.autoPublish}
                  onCheckedChange={(v) => field('autoPublish', v)}
                />
              </label>
              <Button
                disabled={busy}
                onClick={() =>
                  mutation('class-settings', {
                    classId: s.selected,
                    maxSize: Number(form.maxSize),
                    deadline:
                      cls.isPrimary || !cls.primaryDeadline
                        ? form.deadline
                        : undefined,
                    autoPublish: !!form.autoPublish,
                  })
                }
              >
                保存规则
              </Button>
            </>
          )}
          {modal?.type !== 'profile' && (
            <DialogFooter>
              <Button
                variant="ghost"
                disabled={busy}
                onClick={() => setModal(null)}
              >
                关闭
              </Button>
            </DialogFooter>
          )}
        </DialogContent>
      </Dialog>
      <button
        className="assist-fab"
        aria-label="问小课"
        aria-expanded={assistOpen}
        onClick={() => setAssistOpen((o) => !o)}
      >
        <Sparkles size={19} />
        问小课
      </button>
      {mdPreview && (
        <DocPreviewPanel
          fileId={mdPreview.fileId}
          name={mdPreview.name}
          onClose={() => setMdPreview(null)}
        />
      )}
      {assistOpen && (
        <div className="assist-panel" role="dialog" aria-label="小课助手">
          <header className="assist-head">
            <span className="assist-title">
              <Sparkles size={16} />
              小课助手
            </span>
            <span className="assist-actions">
              {s.user && (
                <button
                  className="assist-feedback-btn"
                  onClick={() => open('feedback')}
                >
                  提改进意见
                </button>
              )}
              <button
                className="assist-close"
                aria-label="关闭小课助手"
                onClick={() => setAssistOpen(false)}
              >
                <X size={16} />
              </button>
            </span>
          </header>
          {!s.user ? (
            <div className="assist-login">
              <p>
                你好，我是小课，课序平台的使用助手。登录后可以问我平台使用问题，也可以提交改进意见。
              </p>
              <Button size="sm" onClick={() => open('login')}>
                <Mail size={15} />
                邮箱登录
              </Button>
            </div>
          ) : (
            <>
              <div className="assist-messages" ref={assistScrollRef}>
                {!assistMsgs.length && (
                  <div className="assist-msg bot">
                    <p>
                      你好，我是小课。加入课堂、组队、提交实验或查看成绩有问题，都可以问我。
                    </p>
                  </div>
                )}
                {assistMsgs.map((m: Any) => (
                  <div
                    key={m.id}
                    className={
                      'assist-msg ' +
                      (m.role === 'user'
                        ? 'user'
                        : m.role === 'system'
                          ? 'system'
                          : 'bot')
                    }
                  >
                    <p>{m.content}</p>
                    {m.error && (
                      <button
                        className="assist-feedback-btn"
                        onClick={() => open('feedback')}
                      >
                        提改进意见
                      </button>
                    )}
                  </div>
                ))}
                {assistSending && (
                  <div className="assist-msg bot thinking">
                    <LoaderCircle size={14} className="spin" />
                    <p>小课思考中…</p>
                  </div>
                )}
              </div>
              <div className="assist-composer">
                <input
                  value={assistText}
                  onChange={(e) => setAssistText(e.target.value)}
                  onKeyDown={(e) => {
                    if (
                      e.key === 'Enter' &&
                      !e.nativeEvent.isComposing &&
                      !e.shiftKey
                    ) {
                      e.preventDefault();
                      sendAssist();
                    }
                  }}
                  placeholder="向小课提问…"
                  aria-label="向小课提问"
                  disabled={assistSending}
                />
                <button
                  aria-label="发送"
                  disabled={assistSending || !assistText.trim()}
                  onClick={sendAssist}
                >
                  <Send size={16} />
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </SidebarProvider>
  );
}
