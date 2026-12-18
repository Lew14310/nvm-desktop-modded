import { GlobalEnvironment } from '@/components/global-environment';
import { useTerminalDock } from '@/components/terminal-dock';
import { WorkspaceRemoveDialog } from '@/components/workspace-remove-dialog';
import { workspaceStyles } from '@/components/workspace-layout';
import { useCopyToClipboard } from '@/hooks/use-copy-to-clipboard';
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Input,
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui';
import { VsCodeLogo } from '@/components/vscode-logo';
import { WebStormLogo } from '@/components/webstorm-logo';
import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  rectSortingStrategy,
  SortableContext,
  useSortable,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { open as openDialog } from '@tauri-apps/plugin-dialog';
import dayjs from 'dayjs';
import {
  AppWindow,
  Check,
  Code2,
  Copy,
  Folder,
  FolderPlus,
  Globe2,
  GripVertical,
  LoaderCircle,
  Pencil,
  Terminal,
  TriangleAlert,
} from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useLoaderData } from 'react-router';
import { toast } from 'sonner';

import { cn } from '@/lib/utils';
import { getCurrent } from '@/services/api';
import {
  openWebIdeInBrowser,
  openWebIdeInWindow,
} from '@/services/web-ide-window';
import { useAppContext } from '@/app-context';
import {
  addProjects,
  groupList,
  installedList,
  openDir,
  openProjectTerminal,
  openWithVSCode,
  openWithWebStorm,
  projectList,
  projectScripts,
  syncProjectVersion,
  updateGroups,
  updateProjects,
  updateProjectsWithoutTray,
} from '@/services/cmds';
import { useTranslation } from 'react-i18next';

import { NodeTabs } from '@/pages/versions/node-tabs';

export async function loader() {
  const versions = await Promise.all([
    projectList(),
    groupList(),
    installedList(),
  ]);

  return versions;
}

/** Display name falls back to the folder name, which is what actually lives on disk. */
const displayName = (project: Nvmd.Project) => project.alias || project.name;

const versionLabel = (project: Nvmd.Project, groups: Nvmd.Group[]) => {
  if (!project.version) return '—';
  const group = groups.find(({ name }) => name === project.version);
  return group?.version
    ? `${project.version} · v${group.version}`
    : `v${project.version}`;
};

function ProjectCard({
  project,
  versionLabel: label,
  versionControl,
  copiedPath,
  onCopyPath,
  onRename,
  onOpenDir,
  onOpenVSCode,
  onOpenWebIdeBrowser,
  onOpenWebIdeWindow,
  onOpenWebStorm,
  onOpenTerminal,
  onRemove,
}: {
  project: Nvmd.Project;
  versionLabel: string;
  versionControl: ReactNode;
  copiedPath: string | null;
  onCopyPath: () => void;
  onRename: (alias: string) => void;
  onOpenDir: () => void;
  onOpenVSCode: () => void;
  onOpenWebIdeBrowser: () => void;
  onOpenWebIdeWindow: () => void;
  onOpenWebStorm: () => void;
  onOpenTerminal: (script?: string) => void;
  onRemove: () => Promise<void>;
}) {
  const { t } = useTranslation();
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: project.path });

  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const skipCommit = useRef(false);
  const name = displayName(project);

  // Scripts are read on first open so a long project list never touches disk
  // unless the user actually asks for the terminal menu.
  const [scripts, setScripts] = useState<Nvmd.ProjectScript[] | null>(null);
  const [scriptsLoading, setScriptsLoading] = useState(false);

  const loadScripts = () => {
    if (scripts || scriptsLoading) return;
    setScriptsLoading(true);
    projectScripts(project.path)
      .then(setScripts)
      .catch(() => setScripts([]))
      .finally(() => setScriptsLoading(false));
  };

  const openExternalTerminal = () => {
    openProjectTerminal(project.path).catch(() => {
      toast.error(t('Project-Terminal-Failed'));
    });
  };

  const startEdit = () => {
    setDraft(project.alias ?? '');
    skipCommit.current = false;
    setEditing(true);
  };

  const commit = () => {
    setEditing(false);
    if (skipCommit.current) {
      skipCommit.current = false;
      return;
    }
    const next = draft.trim();
    if (next === (project.alias ?? '')) return;
    onRename(next);
  };

  const cancel = () => {
    skipCommit.current = true;
    setEditing(false);
  };

  return (
    <article
      ref={setNodeRef}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
      }}
      className={
        isDragging
          ? 'nvmd-node-card is-dragging group flex min-w-0 flex-col gap-2 p-3'
          : 'nvmd-node-card group flex min-w-0 flex-col gap-2 p-3'
      }
    >
      <div className='flex items-start gap-2'>
        <span className='grid size-7 shrink-0 place-items-center rounded-lg bg-background/70 text-muted-foreground'>
          <Folder className='size-3.5' />
        </span>

        <div className='min-w-0 flex-1'>
          {editing ? (
            <Input
              autoFocus
              maxLength={48}
              aria-label={t('Display-Name')}
              placeholder={project.name}
              title={t('Display-Name-Hint')}
              value={draft}
              className='h-6 px-2 text-sm'
              onChange={(event) => setDraft(event.target.value)}
              onBlur={commit}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  event.currentTarget.blur();
                } else if (event.key === 'Escape') {
                  event.preventDefault();
                  skipCommit.current = true;
                  event.currentTarget.blur();
                  cancel();
                }
              }}
            />
          ) : (
            <button
              type='button'
              title={t('Edit-Display-Name')}
              aria-label={`${t('Edit-Display-Name')} · ${name}`}
              className='flex min-w-0 max-w-full items-center gap-1.5 rounded-md text-left outline-none focus-visible:ring-2 focus-visible:ring-ring'
              onClick={startEdit}
            >
              <span className='truncate text-sm leading-5 font-medium'>
                {name}
              </span>
              <Pencil className='size-3 shrink-0 text-muted-foreground/40 transition-colors group-hover:text-muted-foreground' />
            </button>
          )}

          {(project.alias || project.updateAt) && (
            <p className='mt-0.5 flex min-w-0 items-center gap-1.5 text-[0.625rem] leading-4 text-muted-foreground'>
              {project.alias ? (
                <>
                  <span
                    className='truncate font-mono'
                    title={`${t('Folder-Name')} · ${project.name}`}
                  >
                    {project.name}
                  </span>
                  {project.updateAt && (
                    <span className='shrink-0 opacity-50'>·</span>
                  )}
                </>
              ) : null}
              {project.updateAt && (
                <span className='shrink-0 tabular-nums'>
                  {dayjs(project.updateAt).format('YYYY-MM-DD')}
                </span>
              )}
            </p>
          )}

          {!project.active && (
            <p className='mt-0.5 inline-flex items-center gap-1 text-[0.625rem] leading-4 font-medium text-destructive'>
              <TriangleAlert className='size-3 shrink-0' />
              {t('Invalid-project-path')}
            </p>
          )}
        </div>

        <Button
          {...attributes}
          {...listeners}
          variant='ghost'
          size='icon-xs'
          aria-label={t('Drag-To-Reorder')}
          className='-mt-1 -mr-1 shrink-0 cursor-grab text-muted-foreground/40 hover:bg-transparent hover:text-foreground active:cursor-grabbing'
        >
          <GripVertical className='size-3.5' />
        </Button>
      </div>

      <div className='flex min-w-0 items-center gap-0.5'>
        <button
          type='button'
          disabled={!project.active}
          title={project.path}
          className={
            project.active
              ? 'min-w-0 flex-1 cursor-pointer truncate rounded-md text-left font-mono text-[0.6875rem] text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring'
              : 'min-w-0 flex-1 truncate rounded-md text-left font-mono text-[0.6875rem] text-muted-foreground line-through opacity-60'
          }
          onClick={onOpenDir}
        >
          {project.path}
        </button>
        <Button
          variant='ghost'
          size='icon-xs'
          title={t('Copy-Path')}
          aria-label={t('Copy-Path')}
          className='size-6 shrink-0 text-muted-foreground hover:bg-background/70'
          onClick={onCopyPath}
        >
          {copiedPath === project.path ? (
            <Check className='size-3' />
          ) : (
            <Copy className='size-3' />
          )}
        </Button>
        <Button
          variant='ghost'
          size='icon-xs'
          title={t('open-with-vscode')}
          aria-label={t('open-with-vscode')}
          className='size-6 shrink-0 text-muted-foreground hover:bg-background/70'
          onClick={onOpenVSCode}
        >
          <VsCodeLogo className='size-3.5' />
        </Button>
        <Button
          variant='ghost'
          size='icon-xs'
          title={t('WebIde-Open')}
          aria-label={t('WebIde-Open')}
          className='size-6 shrink-0 text-muted-foreground hover:bg-background/70'
          onClick={onOpenWebIdeWindow}
        >
          <Code2 className='size-3.5' />
        </Button>
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                variant='ghost'
                size='icon-xs'
                aria-label={t('open-with-webstorm')}
                className='size-6 shrink-0 text-muted-foreground hover:bg-background/70'
                onClick={onOpenWebStorm}
              >
                <WebStormLogo className='size-3.5' />
              </Button>
            }
          />
          <TooltipContent>{t('open-with-webstorm')}</TooltipContent>
        </Tooltip>
      </div>

      <div className='mt-auto space-y-1.5'>
        <div className='min-w-0'>{versionControl}</div>
        <div className='flex items-center justify-end gap-1'>
          <WorkspaceRemoveDialog
            kind='project'
            name={name}
            details={[
              { label: t('Project-Path'), value: project.path },
              { label: t('Version'), value: label },
            ]}
            onConfirm={onRemove}
          />
          <DropdownMenu
            onOpenChange={(open) => {
              if (open) loadScripts();
            }}
          >
            <DropdownMenuTrigger
              render={
                <Button
                  size='xs'
                  variant='ghost'
                  title={t('Project-Terminal')}
                  aria-label={`${t('Project-Terminal')} · ${name}`}
                  disabled={!project.active}
                  className={workspaceStyles.terminalAction}
                >
                  <Terminal />
                  {t('Project-Terminal')}
                </Button>
              }
            />
            <DropdownMenuContent
              align='end'
              className='max-h-80 w-72 overflow-y-auto rounded-xl p-1.5'
            >
              <DropdownMenuItem onClick={() => onOpenTerminal()}>
                <Terminal className='text-muted-foreground' />
                {t('Project-Terminal-Open')}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={openExternalTerminal}>
                <Terminal className='text-muted-foreground' />
                {t('Project-Terminal-External')}
              </DropdownMenuItem>

              {scriptsLoading ? (
                <p className='flex items-center gap-1.5 px-2 py-1.5 text-[0.625rem] text-muted-foreground'>
                  <LoaderCircle className='size-3 animate-spin' />
                  {t('Project-Terminal-Loading')}
                </p>
              ) : scripts?.length ? (
                <>
                  <DropdownMenuSeparator />
                  <p className='px-2 py-1 text-[0.625rem] font-medium text-muted-foreground'>
                    {t('Project-Terminal-Scripts')}
                  </p>
                  {scripts.map((item) => (
                    <DropdownMenuItem
                      key={item.name}
                      onClick={() => onOpenTerminal(item.name)}
                      className='flex-col items-start gap-0.5'
                    >
                      <span className='font-mono text-xs'>{item.name}</span>
                      <span className='w-full truncate text-[0.625rem] text-muted-foreground'>
                        {item.script}
                      </span>
                    </DropdownMenuItem>
                  ))}
                </>
              ) : scripts ? (
                <p className='px-2 py-1.5 text-[0.625rem] text-muted-foreground'>
                  {t('Project-Terminal-No-Scripts')}
                </p>
              ) : null}
            </DropdownMenuContent>
          </DropdownMenu>
          <Button
            size='xs'
            variant='ghost'
            title={t('Project-Develop-Browser')}
            aria-label={`${t('Project-Develop-Browser')} · ${name}`}
            className={cn(
              workspaceStyles.terminalAction,
              'gap-1 px-2 text-[0.6875rem]',
            )}
            onClick={onOpenWebIdeBrowser}
          >
            <Globe2 />
            {t('Project-Develop-Browser')}
          </Button>
          <Button
            size='xs'
            variant='ghost'
            title={t('Project-Develop-Window')}
            aria-label={`${t('Project-Develop-Window')} · ${name}`}
            className={cn(
              workspaceStyles.terminalAction,
              'gap-1 px-2 text-[0.6875rem]',
            )}
            onClick={onOpenWebIdeWindow}
          >
            <AppWindow />
            {t('Project-Develop-Window')}
          </Button>
        </div>
      </div>
    </article>
  );
}

export const Component: React.FC = () => {
  const [allProjects, allGroups, allInstalledVersions] =
    useLoaderData<[Nvmd.Project[], Nvmd.Group[], Array<string>]>();

  const [installedVersions, setInstalledVersions] = useState<string[]>(
    () => allInstalledVersions,
  );
  const [projects, setProjects] = useState<Nvmd.Project[]>(() => allProjects);
  const [groups, setGroups] = useState<Nvmd.Group[]>(() => allGroups);

  const { t } = useTranslation();
  const [copiedPath, copyPath] = useCopyToClipboard();
  const { settings } = useAppContext();
  const { directory } = settings;
  const { openTerminal: openTerminalTab } = useTerminalDock();
  // 网页版 IDE 两种打开方式：系统窗口（无边框独立窗口）/ 系统浏览器（新标签页）
  const showOpenWebIdeError = (error: unknown) => {
    toast.error(`${t('WebIde-Open-Failed')}: ${String(error)}`);
  };
  const openWebIdeWindow = (project: Nvmd.Project) => {
    void openWebIdeInWindow(displayName(project)).catch(showOpenWebIdeError);
  };
  const openWebIdeBrowser = (project: Nvmd.Project) => {
    void openWebIdeInBrowser(displayName(project)).catch(showOpenWebIdeError);
  };

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 4 } }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 180, tolerance: 6 },
    }),
    useSensor(KeyboardSensor),
  );

  useEffect(() => {
    const current = getCurrent();
    const projectListener = current.listen<string>(
      'nvm-desktop://refresh-project-info',
      async ({ payload }) => {
        const [projects, groups] = await Promise.all([
          projectList(),
          groupList(),
        ]);
        setProjects(projects);
        setGroups(groups);
        if (payload)
          toast.success(
            t('Restart-Terminal', {
              version: `v${payload}`,
            }),
          );
      },
    );

    const versionListener = current.listen<string>(
      'nvm-desktop://refresh-version-info',
      async () => {
        const installed = await installedList();
        setProjects([...projects]);
        setInstalledVersions([...installed]);
      },
    );

    return () => {
      projectListener.then((fn) => fn());
      versionListener.then((fn) => fn());
    };
  }, [t, projects]);

  useEffect(() => {
    const fetcher = async () => {
      const iVersions = await installedList();
      setInstalledVersions(iVersions);
    };

    fetcher();
  }, [directory]);

  // add project (multiple)
  const onAddProject = async () => {
    const paths = await openDialog({
      title: t('Add-Project'),
      directory: true,
      multiple: true,
    });
    if (paths === null) return;

    const needAddProjects: Nvmd.Project[] = paths.map((path) => {
      const name = path.split(OS_PLATFORM === 'win32' ? '\\' : '/').pop()!,
        now = new Date().toISOString();

      return {
        name,
        path,
        active: true,
        createAt: now,
        updateAt: now,
      };
    });

    try {
      await addProjects(needAddProjects);
    } catch (err) {
      toast.error(err);
    }
    // refresh data
    const allProjects = await projectList();
    setProjects(allProjects);
  };

  const onRename = async (path: string, alias: string) => {
    const value = alias.trim();
    const next = projects.map((project) =>
      project.path === path
        ? { ...project, alias: value || undefined }
        : project,
    );

    setProjects(next);
    try {
      // the folder name is untouched, so the tray menu needs no rebuild
      await updateProjectsWithoutTray(next);
    } catch (err) {
      toast.error(err);
      const fresh = await projectList();
      setProjects(fresh);
    }
  };

  const onOpenDir = async (path: string) => {
    try {
      await openDir(path);
    } catch {
      toast.error(t('Invalid-project-path'));
    }
  };

  const onOpenVSCode = async (path: string) => {
    try {
      await openWithVSCode(path);
    } catch {
      toast.error(t('VSCode-code-command-not-found'));
    }
  };

  const onOpenWebStorm = async (path: string) => {
    try {
      await openWithWebStorm(path);
    } catch {
      toast.error(t('WebStorm-command-not-found'));
    }
  };

  const onRemove = async (project: Nvmd.Project) => {
    const needUpdateGroups = groups.map((group) => ({ ...group }));
    let needUpdate: boolean = false;
    needUpdateGroups.forEach((group) => {
      if (group.name === project.version) {
        needUpdate = true;
        group.projects = group.projects.filter(
          (proPath) => proPath !== project.path,
        );
      }
    });

    const newProjects = projects.filter(
      ({ path: source }) => source !== project.path,
    );
    if (needUpdate) {
      await updateProjectsWithoutTray(newProjects, project.path);
    } else {
      await updateProjects(newProjects, project.path);
    }
    setProjects(newProjects);

    if (needUpdate) {
      await updateGroups(needUpdateGroups);
      setGroups(needUpdateGroups);
    }
  };

  const onChangeVersion = async (
    project: Nvmd.Project,
    newVersion: string | null,
  ) => {
    if (newVersion === null) return;
    const { path, version } = project;
    // fromGroup: whether to switch from group, need to remove
    // toGroup: whether to switch to group, need to add
    const fromGroup = groups.find(({ name }) => name === version),
      toGroup = groups.find(({ name }) => name === newVersion);
    try {
      const targetVersion = toGroup ? toGroup.version : newVersion || '';
      const code = await syncProjectVersion(path, targetVersion);

      const needUpdateGroups = groups.map((group) => ({ ...group }));
      let needUpdate: boolean = false;
      needUpdateGroups.forEach((group) => {
        if (fromGroup && group.name === version) {
          needUpdate = true;
          group.projects = group.projects.filter((proPath) => proPath !== path);
        }

        if (toGroup && group.name === newVersion) {
          needUpdate = true;
          group.projects = [path].concat(group.projects);
        }
      });

      const newProjects = projects.map((item) =>
        item.path === path
          ? {
              ...item,
              version: toGroup ? toGroup.name : newVersion || '',
              active: code === 200,
              updateAt: new Date().toISOString(),
            }
          : item,
      );

      if (needUpdate) {
        await updateProjectsWithoutTray(newProjects);
      } else {
        await updateProjects(newProjects);
      }
      setProjects(newProjects);

      if (needUpdate) {
        await updateGroups(needUpdateGroups);
        setGroups(needUpdateGroups);
      }

      if (code === 200)
        toast.success(
          t('Restart-Terminal', {
            version: `v${targetVersion}`,
          }),
        );
      else toast.error(`Project not found, please check it`);
    } catch {
      toast.error('Something went wrong');
    }
  };

  const reorderRow = (draggedRowIndex: number, targetRowIndex: number) => {
    setProjects((previous) => {
      const newProject = [...previous];
      const [draggedProject] = newProject.splice(draggedRowIndex, 1);
      if (!draggedProject) return previous;

      newProject.splice(targetRowIndex, 0, draggedProject);
      updateProjects(newProject);

      return newProject;
    });
  };

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    const from = projects.findIndex(({ path }) => path === active.id);
    const to = projects.findIndex(({ path }) => path === over.id);
    if (from < 0 || to < 0) return;
    reorderRow(from, to);
  };

  const openTerminal = (project: Nvmd.Project, script?: string) => {
    openTerminalTab({
      path: project.path,
      name: displayName(project),
      script,
    });
  };

  const versionControl = (project: Nvmd.Project) => (
    <Select
      items={[
        ...installedVersions.map((value) => ({
          value,
          label: `v${value}`,
        })),
        ...groups.map(({ name }) => ({ value: name, label: name })),
      ]}
      value={project.version ?? ''}
      onValueChange={(next) => onChangeVersion(project, next)}
    >
      <SelectTrigger
        className='h-7 w-full min-w-0 rounded-lg border-0 bg-surface-50 px-2 text-xs shadow-none hover:bg-surface-hover-80'
        aria-label={t('Select-Version')}
      >
        <SelectValue placeholder={t('Select-Version')} />
      </SelectTrigger>
      <SelectContent
        alignItemWithTrigger={false}
        align='start'
        className={`${workspaceStyles.popover} max-h-[min(22rem,var(--available-height))] max-w-[calc(100dvw-2rem)]`}
      >
        <SelectGroup>
          <SelectLabel className='px-2 py-2 text-[0.625rem] font-medium text-muted-foreground'>
            {t('Versions')}
          </SelectLabel>
          {installedVersions.map((version) => (
            <SelectItem
              key={version}
              value={version}
              className={`${workspaceStyles.option} font-mono`}
            >
              v{version}
            </SelectItem>
          ))}
        </SelectGroup>
        <SelectGroup>
          <SelectLabel className='px-2 py-2 text-[0.625rem] font-medium text-muted-foreground'>
            {t('Groups')}
          </SelectLabel>
          {groups.map(({ name, desc }) => (
            <SelectItem
              key={name}
              value={name}
              title={`${name} (${desc})`}
              className={workspaceStyles.option}
            >
              {name}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  );

  return (
    <div className='flex h-full min-h-0 min-w-0 flex-col'>
      <section
        id='project-catalog'
        className='flex min-h-0 flex-1 flex-col overflow-hidden'
      >
        <NodeTabs
          className='pt-0'
          counts={{ projects: projects.length }}
          actions={
            <>
              <GlobalEnvironment />
              <span className='hidden text-[0.625rem] text-muted-foreground sm:inline'>
                {t('Drag-To-Reorder')}
              </span>
              <Button
                variant='secondary'
                className={workspaceStyles.headerAction}
                onClick={onAddProject}
              >
                <FolderPlus className='size-4' />
                {t('Add-Project')}
              </Button>
            </>
          }
        />

        <div className='scrollbar-hidden min-h-0 flex-1 overflow-y-auto overscroll-contain pt-3 pb-10'>
          {projects.length ? (
            <DndContext
              sensors={sensors}
              collisionDetection={closestCenter}
              onDragEnd={onDragEnd}
            >
              <SortableContext
                items={projects.map(({ path }) => path)}
                strategy={rectSortingStrategy}
              >
                <div className='grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-3'>
                  {projects.map((project) => (
                    <ProjectCard
                      key={project.path}
                      project={project}
                      versionLabel={versionLabel(project, groups)}
                      versionControl={versionControl(project)}
                      copiedPath={copiedPath}
                      onCopyPath={() => copyPath(project.path)}
                      onRename={(alias) => onRename(project.path, alias)}
                      onOpenDir={() => onOpenDir(project.path)}
                      onOpenVSCode={() => onOpenVSCode(project.path)}
                      onOpenWebIdeBrowser={() => openWebIdeBrowser(project)}
                      onOpenWebIdeWindow={() => openWebIdeWindow(project)}
                      onOpenWebStorm={() => onOpenWebStorm(project.path)}
                      onOpenTerminal={(script) => openTerminal(project, script)}
                      onRemove={() => onRemove(project)}
                    />
                  ))}
                </div>
              </SortableContext>
            </DndContext>
          ) : (
            <div className='flex flex-col items-center justify-center gap-2 py-16 text-center text-muted-foreground'>
              <span className='mb-1 grid size-11 place-items-center rounded-xl bg-primary/8 text-muted-foreground'>
                <Folder className='size-5' strokeWidth={1.5} />
              </span>
              <p className='text-sm font-medium text-foreground'>
                {t('Projects-Empty')}
              </p>
              <p className='max-w-72 text-xs leading-relaxed'>
                {t('Projects-Empty-Description')}
              </p>
            </div>
          )}
        </div>
      </section>
    </div>
  );
};

Component.displayName = 'Projects';
