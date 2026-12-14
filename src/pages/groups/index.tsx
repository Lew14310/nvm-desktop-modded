import { PAGE_HEADER_CLASS } from '@/components/page-header';
import { WorkspaceRemoveDialog } from '@/components/workspace-remove-dialog';
import { workspaceStyles } from '@/components/workspace-layout';
import {
  Button,
  Combobox,
  ComboboxChip,
  ComboboxChips,
  ComboboxChipsInput,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxItem,
  ComboboxList,
  ComboboxValue,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  useComboboxAnchor,
} from '@/components/ui';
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
import { FolderTree, GripVertical } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useLoaderData } from 'react-router';
import { toast } from 'sonner';
import { GroupCreator } from './group-creator';

import { useAppContext } from '@/app-context';
import { saveGroupProjects } from '@/lib/group-projects';
import { getCurrent } from '@/services/api';
import {
  batchUpdateProjectVersion,
  groupList,
  installedList,
  projectList,
  syncProjectVersion,
  updateGroups,
  updateGroupVersion,
  updateProjectsWithoutTray,
} from '@/services/cmds';
import { useTranslation } from 'react-i18next';

import { NodeTabs } from '@/pages/versions/node-tabs';

export async function loader() {
  const loadData = await Promise.all([
    projectList(),
    groupList(),
    installedList(),
  ]);

  return loadData;
}

function GroupCard({
  group,
  index,
  projects,
  groups,
  installedVersions,
  removeDetails,
  onVersionChange,
  onProjectsChange,
  onRemove,
}: {
  group: Nvmd.Group;
  index: number;
  projects: Nvmd.Project[];
  groups: Nvmd.Group[];
  installedVersions: string[];
  removeDetails: { label: string; value: string }[];
  onVersionChange: (index: number, version: string) => Promise<void>;
  onProjectsChange: (projects: Nvmd.Project[], groups: Nvmd.Group[]) => void;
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
  } = useSortable({ id: group.name });
  const groupProjects = group.projects ?? [];

  return (
    <article
      ref={setNodeRef}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
      }}
      className={
        isDragging
          ? 'flex min-w-0 flex-col gap-2 rounded-2xl bg-surface-40 p-3 opacity-80 shadow-lg ring-1 ring-primary/20'
          : 'flex min-w-0 flex-col gap-2 rounded-2xl bg-surface-40 p-3 transition-colors hover:bg-surface-60'
      }
    >
      <div className='flex items-start gap-2'>
        <span className='grid size-7 shrink-0 place-items-center rounded-lg bg-background/70 text-muted-foreground'>
          <FolderTree className='size-3.5' />
        </span>

        <div className='min-w-0 flex-1'>
          <p
            className='truncate text-sm leading-5 font-medium'
            title={group.name}
          >
            {group.name}
          </p>
          <p className='mt-0.5 flex min-w-0 items-center gap-1.5 text-[0.625rem] leading-4 text-muted-foreground'>
            <span className='truncate' title={group.desc}>
              {group.desc || '—'}
            </span>
            <span className='shrink-0 opacity-50'>·</span>
            <span className='shrink-0 tabular-nums'>
              {t('Project-Count', { count: groupProjects.length })}
            </span>
          </p>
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

      <div className='flex items-center gap-1.5'>
        <div className='min-w-0 flex-1'>
          <Select
            items={installedVersions.map((value) => ({
              value,
              label: `v${value}`,
            }))}
            value={group.version}
            onValueChange={(next) => {
              if (next === null) return;
              onVersionChange(index, next);
            }}
          >
            <SelectTrigger
              className='h-7 w-full min-w-0 rounded-lg border-0 bg-surface-50 px-2 text-xs shadow-none hover:bg-surface-hover-80'
              aria-label={t('Select-Version')}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent
              alignItemWithTrigger={false}
              align='start'
              className={`${workspaceStyles.popover} max-h-[min(22rem,var(--available-height))] max-w-[calc(100dvw-2rem)]`}
            >
              {installedVersions.map((version) => (
                <SelectItem
                  key={version}
                  value={version}
                  className={`${workspaceStyles.option} font-mono`}
                >
                  v{version}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <WorkspaceRemoveDialog
          kind='group'
          name={group.name}
          details={removeDetails}
          onConfirm={onRemove}
        />
      </div>

      <MultiSelectProject
        name={group.name}
        version={group.version}
        value={groupProjects}
        projects={projects}
        groups={groups}
        onSubmit={onProjectsChange}
      />
    </article>
  );
}

export const Component: React.FC = () => {
  const [allProjects, allGroups, allInstalledVersions] =
    useLoaderData<[Nvmd.Project[], Nvmd.Group[], Array<string>]>();

  const [groups, setGroups] = useState<Nvmd.Group[]>(() => allGroups);
  const [installedVersions, setInstalledVersions] = useState<string[]>(
    () => allInstalledVersions,
  );
  const [projects, setProjects] = useState<Nvmd.Project[]>(() => allProjects);

  const { t } = useTranslation();
  const { settings } = useAppContext();
  const { directory } = settings;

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
        if (groups) setGroups(groups);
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
        setGroups([...groups]);
        setInstalledVersions([...installed]);
      },
    );

    return () => {
      projectListener.then((fn) => fn());
      versionListener.then((fn) => fn());
    };
  }, [t, groups]);

  useEffect(() => {
    const fetcher = async () => {
      const iVersions = await installedList();
      setInstalledVersions(iVersions);
    };

    fetcher();
  }, [directory]);

  const onVersionChange = async (index: number, newVersion: string) => {
    const group = groups[index];
    if (!group) return;

    try {
      const newGroups = [...groups];
      newGroups[index] = { ...group, version: newVersion };
      await Promise.all([
        updateGroupVersion(group.name, newVersion),
        batchUpdateProjectVersion(group.projects ?? [], newVersion),
      ]);

      setGroups(newGroups);
      toast.success(
        t('Restart-Terminal', {
          version: `v${newVersion}`,
        }),
      );
    } catch (err) {
      toast.error(err);
    }
  };

  const onRemove = async (group: Nvmd.Group) => {
    const groupProjects = group.projects ?? [];
    const newProjects = projects.map((project) =>
      groupProjects.includes(project.path)
        ? { ...project, version: '' }
        : project,
    );

    await Promise.all([
      batchUpdateProjectVersion(groupProjects, ''),
      updateProjectsWithoutTray(newProjects),
    ]);

    const newGroups = groups.filter(({ name }) => name !== group.name);
    await updateGroups(newGroups);

    setProjects(newProjects);
    setGroups(newGroups);
  };

  const reorderRow = (draggedRowIndex: number, targetRowIndex: number) => {
    setGroups((previous) => {
      const newGroups = [...previous];
      const [draggedGroup] = newGroups.splice(draggedRowIndex, 1);
      if (!draggedGroup) return previous;

      newGroups.splice(targetRowIndex, 0, draggedGroup);
      updateGroups(newGroups);

      return newGroups;
    });
  };

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    const from = groups.findIndex(({ name }) => name === active.id);
    const to = groups.findIndex(({ name }) => name === over.id);
    if (from < 0 || to < 0) return;
    reorderRow(from, to);
  };

  const onSubmit = async (group: Nvmd.Group) => {
    const { projects: groupProjects, version, name } = group;
    const [newProjects, newGroups] = await Promise.all([
      // update projects
      (async () => {
        let needUpdate: boolean = false;
        if (groupProjects && groupProjects.length && version) {
          // Need to update the version of the project
          const newProjects = [...projects],
            paths: string[] = [];
          newProjects.forEach((project) => {
            if (groupProjects.includes(project.path)) {
              needUpdate = true;
              project.version = name;
              paths.push(project.path);
            }
          });

          if (needUpdate) {
            await Promise.all([
              updateProjectsWithoutTray(newProjects),
              batchUpdateProjectVersion(paths, version),
            ]);

            return newProjects;
          }
        }

        return Promise.resolve(undefined);
      })(),
      // update groups
      (async () => {
        // Persist even without projects, so a group can be created from an empty workspace.
        const newGroups = [
          group,
          ...groups.map((existing) => ({
            ...existing,
            projects: existing.projects.filter(
              (path) => !groupProjects.includes(path),
            ),
          })),
        ];
        await updateGroups(newGroups);
        return newGroups;
      })(),
    ]);

    if (newProjects) setProjects(newProjects);
    if (newGroups) setGroups(newGroups);
  };

  return (
    <div className='flex h-full min-h-0 min-w-0 flex-col'>
      <section
        id='group-catalog'
        className='flex min-h-0 flex-1 flex-col overflow-hidden'
      >
        <header className={PAGE_HEADER_CLASS}>
          <div className='flex min-w-0 items-baseline gap-2'>
            <h2 className='truncate text-sm font-semibold'>
              {t('Group-Catalog')}
            </h2>
            <span className='text-xs text-muted-foreground tabular-nums'>
              {t('Group-Count', { count: groups.length })}
            </span>
          </div>
          <div className='flex shrink-0 items-center gap-2.5'>
            <span className='hidden text-[0.625rem] text-muted-foreground sm:inline'>
              {t('Drag-To-Reorder')}
            </span>
            <GroupCreator
              projects={projects}
              groups={groups}
              versions={installedVersions}
              onSubmit={onSubmit}
            />
          </div>
        </header>

        <NodeTabs />

        <div className='scrollbar-hidden min-h-0 flex-1 overflow-y-auto overscroll-contain pt-3 pb-10'>
          {groups.length ? (
            <DndContext
              sensors={sensors}
              collisionDetection={closestCenter}
              onDragEnd={onDragEnd}
            >
              <SortableContext
                items={groups.map(({ name }) => name)}
                strategy={rectSortingStrategy}
              >
                <div className='grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-3'>
                  {groups.map((group, index) => (
                    <GroupCard
                      key={group.name}
                      group={group}
                      index={index}
                      projects={projects}
                      groups={groups}
                      installedVersions={installedVersions}
                      removeDetails={[
                        { label: t('Version'), value: `v${group.version}` },
                        {
                          label: t('Projects'),
                          value: t('Project-Count', {
                            count: (group.projects ?? []).length,
                          }),
                        },
                      ]}
                      onVersionChange={onVersionChange}
                      onProjectsChange={(newProjects, newGroups) => {
                        setProjects(newProjects);
                        setGroups(newGroups);
                      }}
                      onRemove={() => onRemove(group)}
                    />
                  ))}
                </div>
              </SortableContext>
            </DndContext>
          ) : (
            <div className='flex flex-col items-center justify-center gap-2 py-16 text-center text-muted-foreground'>
              <span className='mb-1 grid size-11 place-items-center rounded-xl bg-primary/8 text-muted-foreground'>
                <FolderTree className='size-5' strokeWidth={1.5} />
              </span>
              <p className='text-sm font-medium text-foreground'>
                {t('Groups-Empty')}
              </p>
              <p className='max-w-72 text-xs leading-relaxed'>
                {t('Groups-Empty-Description')}
              </p>
            </div>
          )}
        </div>
      </section>
    </div>
  );
};

Component.displayName = 'Groups';

function MultiSelectProject({
  value = [],
  version,
  name,
  projects = [],
  groups = [],
  onSubmit,
}: {
  value?: string[];
  name: string;
  version: string;
  projects?: Nvmd.Project[];
  groups?: Nvmd.Group[];
  onSubmit?: (projects: Nvmd.Project[], groups: Nvmd.Group[]) => void;
}) {
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const anchor = useComboboxAnchor();
  const { t } = useTranslation();

  return (
    <Combobox
      multiple
      autoHighlight
      value={value}
      items={projects.map((p) => p.path)}
      disabled={saving}
      onValueChange={async (projectsPaths) => {
        if (savingRef.current) return;
        savingRef.current = true;
        setSaving(true);
        try {
          const result = await saveGroupProjects(
            { name, version, selected: projectsPaths, projects, groups },
            {
              writeVersions: batchUpdateProjectVersion,
              // A deleted folder has no version file to clear, but its stale
              // membership must still be removable (sync returns 404).
              clearVersions: (paths) =>
                Promise.all(paths.map((path) => syncProjectVersion(path, ''))),
              saveProjects: updateProjectsWithoutTray,
              saveGroups: updateGroups,
            },
          );
          onSubmit?.(result.projects, result.groups);
        } catch (error) {
          toast.error(t('Group-Projects-Save-Failed'), {
            description: String(error),
          });
        } finally {
          savingRef.current = false;
          setSaving(false);
        }
      }}
    >
      <ComboboxChips
        ref={anchor}
        className='max-h-20 w-full overflow-y-auto rounded-lg border-0 bg-surface-50 text-xs shadow-none'
      >
        <ComboboxValue>
          {(values: string[]) => (
            <>
              {values.map((value: string) => (
                <ComboboxChip
                  key={value}
                  className='max-w-full gap-1 rounded-md bg-primary/8 text-[0.6875rem] [&>button]:shrink-0'
                >
                  <span className='max-w-28 truncate'>
                    {projects.find((p) => p.path === value)?.alias ||
                      projects.find((p) => p.path === value)?.name ||
                      value}
                  </span>
                </ComboboxChip>
              ))}
              <ComboboxChipsInput
                placeholder={
                  values.length === 0 ? t('Select-Projects') : void 0
                }
              />
            </>
          )}
        </ComboboxValue>
      </ComboboxChips>
      <ComboboxContent
        anchor={anchor}
        className={`${workspaceStyles.popover} isolate z-100`}
      >
        <ComboboxEmpty>{t('No-results')}</ComboboxEmpty>
        <ComboboxList>
          {(item: string) => (
            <ComboboxItem
              key={item}
              value={item}
              className={workspaceStyles.option}
            >
              <span className='flex min-w-0 flex-col gap-1'>
                <span className='truncate font-medium'>
                  {projects.find((p) => p.path === item)?.name}
                </span>
                <span className='truncate font-mono text-[0.625rem] text-muted-foreground'>
                  {item}
                </span>
              </span>
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  );
}
