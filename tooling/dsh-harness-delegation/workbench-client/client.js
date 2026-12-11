/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
window.__ModuleLoader__.load({
  id: '@local/dsh-harness-workbench-client',
  factory(require) {
    const React = require('react');
    const { createPortal } = require('react-dom');
    const { IconAgentPresetOutlineRegular, IconSparkleRegular, IconDataOutlineRegular, IconRefreshOutlineRegular, IconCloseOutlineRegular } = require('@deepseek-ai/dsh-client-ui-primitives');
    const h = React.createElement;
    const brandCatalog = new Map();
    const NS = 'local.harness.workbench';
    const ENDPOINT = '/api/local-harness/workbench';
    const CONNECTIONS_ENDPOINT = '/api/local-harness-connections';
    const MANAGEMENT_OPEN_EVENT = 'local-native-harness-management:open';
    const FILE_CHANGES_TARGET = 'local-harness-file-changes';
    const EMPTY_FILE_CHANGES_VIEW = { fileChanges: [] };
    const dictionaries = {
      en: {
        harness: 'Harness', preset: 'Preset', model: 'Model', effort: 'Thinking', moreHarnesses: 'More',
        fast: 'Fast mode', fastEnabled: 'Fast mode on · Click to disable', fastDisabled: 'Fast mode off · Click to enable',
        chooseHarness: 'Select Harness', newHarnessSession: 'New CLI conversation', chooseModel: 'Select model', loading: 'Loading...',
        empty: 'No models available', search: 'Search models', noMatch: 'No matching models',
        refresh: 'Refresh', close: 'Close', unavailable: 'Unavailable', unbound: 'Choose a workspace',
        fixed: 'Harness is fixed after the first message', unknown: 'Outcome unknown. Refresh before trying again.',
        modelsUnavailable: 'Model capabilities unavailable', failed: 'Unable to load choices',
        modelCommand: 'Model', modelDescription: 'Select the conversation model',
        testOnly: 'Test only', defaultEffort: 'Default', currentUnavailable: 'Selected model unavailable',
        delegateTo: 'Delegate to Harness', noTargets: 'No delegation Harnesses available',
        checkingConnection: 'Checking CLI', installHarness: 'Install CLI', configureHarness: 'Use detected CLI',
        installShort: 'Install', configureShort: 'Connect', checkingShort: 'Checking', diagnosticsShort: 'Details',
        manageConnections: 'Open connection diagnostics', connectionActionFailed: 'CLI setup failed. Open connection diagnostics.',
        connectionOutcomeUnknown: 'Setup outcome is unknown. Check connections before retrying.',
        usage: 'Harness usage', usageLoading: 'Loading native usage...', usageEmpty: 'No native usage is available for this Session.',
        usageReadFailed: 'Unable to read native usage.', usageUnknown: 'The Harness did not report usage for this turn.',
        usageSession: 'Session totals', usageLatestTurn: 'Latest turn', usageObservedTurns: 'Stored turns',
        usageTokens: 'Input / output', usageCacheRead: 'Cache read', usageCacheWrite: 'Cache write',
        usageTotal: 'Total tokens',
        usageContext: 'Context', usageOutputSpeed: 'Output speed', usageFirstOutput: 'Time to first output',
        usageNativeCost: 'Native cost', usageTurnNativeCost: 'Turn native cost', usageHistoryLimited: 'Showing retained turns only',
        fileChanges: 'File changes', fileChangesLoading: 'Loading file changes...', fileChangesEmpty: 'No file changes recorded for this Harness Session.',
        fileChangesFailed: 'File changes could not be loaded.', fileChangesTruncated: 'Older file changes were removed to keep this history bounded.',
        fileChangeTurn: 'Turn {turn}', fileChangeInProgress: 'In progress', fileChangeCompleted: 'Completed',
        fileChangeAdd: 'Added', fileChangeUpdate: 'Changed', fileChangeDelete: 'Deleted',
        fileChangeDetailsLoading: 'Loading diff...', fileChangeDetailsFailed: 'Diff could not be loaded.', fileChangeNoDiff: 'No diff is available.',
      },
      zh: {
        harness: 'Harness', preset: '模式', model: '模型', effort: '思考', moreHarnesses: '更多',
        fast: '快速模式', fastEnabled: '快速模式已开启 · 点击关闭', fastDisabled: '快速模式已关闭 · 点击开启',
        chooseHarness: '选择 Harness', newHarnessSession: '新建 CLI 对话', chooseModel: '选择模型', loading: '加载中...',
        empty: '暂无可用模型', search: '搜索模型', noMatch: '未找到匹配模型',
        refresh: '刷新', close: '关闭', unavailable: '不可用', unbound: '请选择工作区',
        fixed: '发送首条消息后 Harness 归属固定', unknown: '操作结果未知，请刷新核对后再试。',
        modelsUnavailable: '模型能力暂不可用', failed: '无法加载选项',
        modelCommand: '模型', modelDescription: '选择当前会话的模型',
        testOnly: '仅测试', defaultEffort: '默认', currentUnavailable: '当前模型不可用',
        delegateTo: '委派给 Harness', noTargets: '没有可用的委派 Harness',
        checkingConnection: '正在检测 CLI', installHarness: '安装 CLI', configureHarness: '接入已发现的 CLI',
        installShort: '安装', configureShort: '接入', checkingShort: '检测中', diagnosticsShort: '诊断',
        manageConnections: '打开连接诊断', connectionActionFailed: 'CLI 配置失败，请打开连接诊断查看。',
        connectionOutcomeUnknown: '安装结果未知，请先核对连接状态，不要重试安装。',
        usage: 'Harness 用量', usageLoading: '正在读取原生用量…', usageEmpty: '此会话没有可用的原生用量。',
        usageReadFailed: '无法读取原生用量。', usageUnknown: 'Harness 未报告本轮用量。',
        usageSession: '会话累计', usageLatestTurn: '最近一轮', usageObservedTurns: '已存轮次',
        usageTokens: '输入 / 输出', usageCacheRead: '缓存读取', usageCacheWrite: '缓存写入',
        usageTotal: 'Token 总数',
        usageContext: '上下文', usageOutputSpeed: '输出速度', usageFirstOutput: '首个输出耗时',
        usageNativeCost: '原生费用', usageTurnNativeCost: '本轮原生费用', usageHistoryLimited: '仅显示保留的轮次',
        fileChanges: '文件变更', fileChangesLoading: '正在加载文件变更…', fileChangesEmpty: '此 Harness 会话尚无文件变更记录。',
        fileChangesFailed: '无法加载文件变更。', fileChangesTruncated: '为控制历史大小，较早的文件变更已移除。',
        fileChangeTurn: '第 {turn} 轮', fileChangeInProgress: '进行中', fileChangeCompleted: '已完成',
        fileChangeAdd: '新增', fileChangeUpdate: '修改', fileChangeDelete: '删除',
        fileChangeDetailsLoading: '正在加载 Diff…', fileChangeDetailsFailed: '无法加载 Diff。', fileChangeNoDiff: '没有可用 Diff。',
      },
    };

    function store(initial) {
      let snapshot = initial;
      const listeners = new Set();
      return {
        getSnapshot: () => snapshot,
        subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
        set(patch) { snapshot = { ...snapshot, ...patch }; for (const listener of listeners) listener(); },
      };
    }
    function errorText(error) {
      if (typeof error === 'string') return error;
      return [error?.code, error?.message].filter(Boolean).join(': ') || 'Request failed';
    }
    const usageIntegerFields = new Set([
      'inputTokens', 'outputTokens', 'cachedInputTokens', 'cacheWriteInputTokens', 'totalTokens',
      'contextUsedTokens', 'contextWindowTokens', 'timeToFirstOutputMs',
    ]);
    const usageNumberFields = new Set(['totalCostUsd', 'outputTokensPerSecond']);
    function validUsageMetrics(value, latest = false) {
      if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
      const allowed = new Set([...usageIntegerFields, ...usageNumberFields, 'costSource',
        ...(latest ? ['turn', 'recordedAtMs'] : [])]);
      if (Object.keys(value).some(field => !allowed.has(field))) return false;
      for (const field of usageIntegerFields) {
        if (value[field] !== undefined && (!Number.isSafeInteger(value[field]) || value[field] < 0)) return false;
      }
      for (const field of usageNumberFields) {
        if (value[field] !== undefined && (typeof value[field] !== 'number' || !Number.isFinite(value[field]) || value[field] < 0)) return false;
      }
      if (latest && (!Number.isSafeInteger(value.turn) || value.turn < 1 ||
          !Number.isSafeInteger(value.recordedAtMs) || value.recordedAtMs < 0)) return false;
      if ((value.contextUsedTokens === undefined) !== (value.contextWindowTokens === undefined) ||
          (value.contextWindowTokens !== undefined && value.contextWindowTokens < 1) ||
          (value.inputTokens !== undefined &&
            (value.cachedInputTokens ?? 0) + (value.cacheWriteInputTokens ?? 0) > value.inputTokens)) return false;
      if (value.costSource !== undefined && value.costSource !== 'native') return false;
      if ((value.totalCostUsd === undefined) !== (value.costSource === undefined)) return false;
      if (value.inputTokens !== undefined && value.outputTokens !== undefined) {
        const total = value.inputTokens + value.outputTokens;
        if ((Number.isSafeInteger(total) && value.totalTokens !== undefined && value.totalTokens !== total) ||
            (!Number.isSafeInteger(total) && value.totalTokens !== undefined)) return false;
      }
      return true;
    }
    function validUsageSnapshot(value) {
      if (value === null) return true;
      return Boolean(value && typeof value === 'object' && !Array.isArray(value) &&
        Object.keys(value).every(field => ['harnessId', 'turnsObserved', 'truncated', 'session', 'latest'].includes(field)) &&
        typeof value.harnessId === 'string' && value.harnessId.length > 0 &&
        Number.isSafeInteger(value.turnsObserved) && value.turnsObserved >= 0 &&
        (value.truncated === undefined || typeof value.truncated === 'boolean') &&
        validUsageMetrics(value.session) && validUsageMetrics(value.latest, true));
    }
    function validConnectionItem(item) {
      return item && typeof item.id === 'string' && /^[a-z][a-z0-9-]*$/.test(item.id) && ['configured', 'found', 'missing', 'broken'].includes(item.status)
        && typeof item.canInstall === 'boolean'
        && (item.diagnostic == null || typeof item.diagnostic === 'string');
    }
    function validConnections(value) {
      return typeof value?.revision === 'string' && /^[a-f0-9]{64}$/.test(value.revision)
        && typeof value.generation === 'string' && value.generation.length > 0
        && Array.isArray(value.items) && value.items.length <= 100
        && new Set(value.items.map(item=>item?.id)).size === value.items.length
        && value.items.every(validConnectionItem)
        && validConnectionOperation(value.operation, value.items)
        && (Array.isArray(value.display?.items)
          && value.display.items.length === value.items.length
          && new Set(value.display.items.map(row => row?.id)).size === value.items.length
          && value.display.items.every(row => row && value.items.some(item => item.id === row.id) && ['main', 'more'].includes(row.section)));
    }
    function validConnectionOperation(operation, items) {
      return operation == null || (['configure', 'install', 'update', 'check-updates', 'set-launch', 'reset-launch', 'move', 'reset-order'].includes(operation.action)
        && (operation.action === 'reset-order' ? operation.harness === null : items.some(item => item.id === operation.harness)));
    }
    function validPreferences(value) {
      return typeof value?.revision === 'string' && /^[a-f0-9]{64}$/.test(value.revision)
        && typeof value.generation === 'string' && value.generation.length > 0 && value.reloadImpact === 'closes-idle-handles'
        && Array.isArray(value.launchSettings) && value.launchSettings.length <= 100
        && new Set(value.launchSettings.map(row => row?.id)).size === value.launchSettings.length
        && value.launchSettings.every(row => typeof row?.id === 'string' && Array.isArray(row.argv) && row.argv.length > 0 && row.argv.length <= 128
          && row.argv.every(validLaunchText) && row.launcherExecutable === row.argv[0]
          && ['automatic', 'explicit'].includes(row.mode)
          && (row.entryIndex === null ? row.cliEntry === null : Number.isSafeInteger(row.entryIndex) && row.entryIndex >= 0
            && row.entryIndex < row.argv.length && row.cliEntry === row.argv[row.entryIndex]))
        && Array.isArray(value.display?.entries)
        && value.display.entries.every(row => typeof row?.id === 'string' && ['main', 'more', 'auto'].includes(row.section))
        && validConnectionOperation(value.operation, value.launchSettings);
    }
    const validLaunchText = value => typeof value === 'string' && Boolean(value.trim()) && value.length <= 4096 && !/[\0\r\n]/.test(value);
    function connectionDisplayItems(data) {
      return data?.display?.items ?? [];
    }
    function createConnectionActions(fetcher = fetch) {
      const state = store({ status: 'idle', data: null, preferences: null, harnessId: null, error: null });
      let inflight = null;
      let postPending = false;
      let generation = 0;
      let needsReconcile = false;
      let progressRead = null;
      let displayPending = false;
      let batchPending = false, stopBatch = false;
      const batchToken = {};
      const read = async (force, harnessId, withPreferences = false, internal = false) => {
        if ((postPending || displayPending) && !internal) return state.getSnapshot().data;
        if (!force && !withPreferences && state.getSnapshot().status === 'ready') return state.getSnapshot().data;
        if (inflight) {
          await inflight;
          if (withPreferences && !state.getSnapshot().preferences) return read(force, harnessId, true, internal);
          return state.getSnapshot().data;
        }
        const current = ++generation;
        const operation = (async () => {
          state.set({ status: 'loading', error: null });
          try {
            const response = await fetcher(CONNECTIONS_ENDPOINT + (force ? `?refresh=1${harnessId ? `&harness=${encodeURIComponent(harnessId)}` : ''}` : ''), { credentials: 'same-origin', cache: 'no-store' });
            const value = await response.json();
            if (!response.ok || !validConnections(value)) throw new Error('Unable to inspect CLI connections');
            if (current !== generation) return state.getSnapshot().data;
            let preferences = state.getSnapshot().preferences;
            if (preferences?.revision !== value.revision || preferences?.generation !== value.generation) preferences = null;
            if (withPreferences || needsReconcile) {
              const result = await fetcher('/api/local-harness-preferences', { credentials: 'same-origin', cache: 'no-store' });
              preferences = await result.json();
              if (!result.ok || !validPreferences(preferences) || preferences.revision !== value.revision
                || preferences.generation !== value.generation) throw new Error('Unable to reconcile CLI preferences');
            }
            if (current !== generation) return state.getSnapshot().data;
            for (const item of value.items) if (item.catalog?.id === item.id) brandCatalog.set(item.id, item.catalog);
            const busy = value.operation || preferences?.operation;
            if (!busy) needsReconcile = false;
            state.set({ status: busy ? 'busy' : 'ready', data: value, preferences, harnessId: busy?.harness ?? null,
              action: busy?.action ?? null, operation: busy ?? null, lastOperation: value.lastOperation ?? null, error: null });
            return value;
          } catch (error) {
            if (current === generation) state.set({ status: needsReconcile ? 'unknown' : 'error', error: 'inspection-failed' });
            throw error;
          }
        })();
        inflight = operation;
        const clear = () => { if (inflight === operation) inflight = null; };
        operation.then(clear, clear);
        return operation;
      };
      const mutateDisplay = async body => {
        const before = state.getSnapshot();
        if (batchPending || displayPending || postPending && (before.status !== 'working' || !['install', 'update', 'check-updates'].includes(before.action))
          || before.status === 'busy' && !['install', 'update', 'check-updates'].includes(before.action)) throw new Error('A CLI connection operation is already running');
        if (needsReconcile || before.status === 'unknown' || before.error === 'conflict') throw new Error('Refresh CLI connections before retrying an uncertain operation');
        displayPending = true;
        const current = ++generation;
        state.set({ displaySaving: true });
        let submitted = false;
        const pair = async () => {
          const response = await fetcher(CONNECTIONS_ENDPOINT, { credentials: 'same-origin', cache: 'no-store' });
          const data = await response.json();
          const owner = await fetcher('/api/local-harness-preferences', { credentials: 'same-origin', cache: 'no-store' });
          const preferences = await owner.json();
          if (!response.ok || !owner.ok || !validConnections(data) || !validPreferences(preferences)
            || data.revision !== preferences.revision || data.generation !== preferences.generation) throw new Error('Unable to reconcile CLI preferences');
          return { data, preferences };
        };
        try {
          const inspected = await pair();
          if (current !== generation || before.data && inspected.data.revision !== before.data.revision) {
            const error = new Error('Refresh CLI connections before retrying a conflict');
            error.managementCode = 'conflict';
            throw error;
          }
          submitted = true;
          const response = await fetcher('/api/local-harness-preferences', { credentials: 'same-origin', cache: 'no-store',
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ ...body, expectedRevision: inspected.data.revision }) });
          const value = await response.json();
          if (!response.ok || value?.status !== 'applied' || !validPreferences(value)) {
            const code = value?.error?.code ?? 'unknown';
            const error = new Error(`CLI display change failed: ${code}`);
            error.managementCode = code;
            throw error;
          }
          const verified = await pair();
          // A concurrent installation owns newer connection state and its final reconciliation.
          if (current === generation) {
            const busy = verified.data.operation || verified.preferences.operation;
            state.set({ ...verified, lastOperation: verified.data.lastOperation ?? null,
              status: postPending ? state.getSnapshot().status : busy ? 'busy' : 'ready',
              ...(postPending ? {} : { harnessId: busy?.harness ?? null, action: busy?.action ?? null, operation: busy ?? null }),
              error: null });
          } else {
            if (inflight) await inflight;
            await read(false, undefined, true, true);
            if (postPending) state.set({ status: 'working', harnessId: before.harnessId, action: before.action });
          }
          return { kind: 'preferences-applied' };
        } catch (error) {
          const unknown = submitted && (!error.managementCode || error.managementCode === 'unknown');
          if (unknown) {
            needsReconcile = true;
            ++generation;
            state.set({ status: 'unknown', error: 'unknown' });
          } else state.set({ error: error.managementCode ?? 'inspection-failed' });
          throw error;
        } finally {
          displayPending = false;
          state.set({ displaySaving: false });
        }
      };
      return {
        getSnapshot: state.getSnapshot,
        subscribe: state.subscribe,
        load: read,
        async inspectOperation() {
          if (progressRead) return progressRead;
          const before = state.getSnapshot();
          if (!['working', 'busy'].includes(before.status) || !['install', 'update', 'check-updates'].includes(before.action)) return;
          const current = generation;
          const operation = (async () => {
            const response = await fetcher(CONNECTIONS_ENDPOINT, { credentials: 'same-origin', cache: 'no-store' });
            const value = await response.json();
            if (!response.ok || !validConnections(value)) throw new Error('Unable to read CLI operation');
            if (current !== generation || !['working', 'busy'].includes(state.getSnapshot().status)) return;
            state.set({ operation: value.operation ?? null, lastOperation: value.lastOperation ?? null });
            if (!postPending && !value.operation) await read(false, undefined, true);
          })();
          progressRead = operation;
          try { await operation; } finally { if (progressRead === operation) progressRead = null; }
        },
        claimOwnerWrite() {
          if (batchPending || postPending || displayPending || needsReconcile || ['busy', 'unknown'].includes(state.getSnapshot().status)) return null;
          postPending = true;
          ++generation;
          state.set({ status: 'working', harnessId: null, action: null, operation: null, error: null });
          let finished = false;
          return (outcome = 'unknown') => {
            if (finished) return;
            finished = true;
            postPending = false;
            needsReconcile = outcome === 'unknown';
            state.set({ status: needsReconcile ? 'unknown' : 'idle', preferences: null, action: null, operation: null,
              error: needsReconcile ? 'unknown' : null });
          };
        },
        async mutate(body, preference = false, owner) {
          if (batchPending && owner !== batchToken) throw new Error('A CLI download queue is running');
          const before = state.getSnapshot();
          const displayOnly = preference && ['move', 'reset-order'].includes(body.action);
          if (displayOnly) return mutateDisplay(body);
          if (postPending || displayPending || before.status === 'busy') throw new Error('A CLI connection operation is already running');
          if (needsReconcile || before.status === 'unknown') throw new Error('Refresh CLI connections before retrying an uncertain operation');
          if (before.error === 'conflict') throw new Error('Refresh CLI connections before retrying a conflict');
          // Own the whole detection + mutation transaction before the first await.
          postPending = true;
          const harnessId = body.harness;
          let submitted = false;
          try {
            await read(body.action !== 'check-updates', harnessId, preference, true);
            const data = state.getSnapshot().data;
            if (data.operation || state.getSnapshot().preferences?.operation) throw new Error('A CLI connection operation is already running');
            if (preference && before.data && before.data.revision !== data.revision) {
              state.set({ status: 'error', error: 'conflict' });
              throw new Error('Refresh CLI connections before retrying a conflict');
            }
            const item = data.items.find(row => row.id === harnessId);
            const action = body.action ?? (item?.status === 'found' ? 'configure' : item?.status === 'missing' ? 'install' : null);
            if (!preference && (!item || !action
              || item.actions && item.actions[action]?.available !== true
              || action === 'install' && (!item.canInstall || !['missing', 'broken'].includes(item.status))
              || action === 'update' && !item.canUpdate)) return { kind: 'diagnostics' };
            ++generation;
            state.set({ status: 'working', harnessId, action, operation: null, error: null });
            submitted = true;
            const response = await fetcher(preference ? '/api/local-harness-preferences' : CONNECTIONS_ENDPOINT, {
              credentials: 'same-origin',
              cache: 'no-store',
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ ...body, action, expectedRevision: data.revision }),
            });
            const value = await response.json();
            if (response.ok && value?.status === 'applied' && typeof value.revision === 'string'
              && typeof value.generation === 'string' && (preference ? validPreferences(value) : validConnectionItem(value.item)
                && value.item.id === harnessId && (action === 'check-updates' || value.item.status === 'configured'))) {
              if (preference) state.set({ preferences: value });
              // A confirmed mutation still needs fresh detection and matching owner state.
              needsReconcile = true;
              await read(action !== 'check-updates', harnessId, true, true);
              const verified = state.getSnapshot();
              return { kind: verified.status !== 'ready' ? 'diagnostics' : preference ? 'preferences-applied' : action === 'check-updates' ? 'checked'
                : verified.data.items.find(row => row.id === harnessId)?.status === 'configured' ? 'configured' : 'diagnostics',
                item: value.item };
            }
            const code = value?.error?.code;
            const unknown = !code || code === 'unknown';
            needsReconcile = unknown;
            ++generation;
            const previous = state.getSnapshot();
            state.set({ status: unknown ? 'unknown' : 'error', harnessId, error: code ?? 'unknown',
              ...(unknown ? {} : { operation: null, data: { ...previous.data, operation: null },
                preferences: previous.preferences ? { ...previous.preferences, operation: null } : null }) });
            const error = new Error(unknown ? 'CLI setup outcome is unknown' : `CLI setup failed: ${code}`);
            error.unknown = unknown;
            throw error;
          } catch (error) {
            if (submitted && state.getSnapshot().status === 'working') {
              needsReconcile = true;
              ++generation;
              state.set({ status: 'unknown', harnessId, error: 'unknown' });
              const unknown = new Error('CLI setup outcome is unknown');
              unknown.unknown = true;
              throw unknown;
            }
            throw error;
          } finally {
            postPending = false;
          }
        },
        async downloadMissing(ids) {
          const before = state.getSnapshot();
          if (batchPending || postPending || displayPending || needsReconcile || ['unknown', 'busy', 'loading'].includes(before.status)
            || before.error === 'conflict') throw new Error('Refresh CLI connections before starting downloads');
          if (!Array.isArray(ids) || !ids.length || ids.length > 100 || new Set(ids).size !== ids.length
            || ids.some(id => !before.data?.items.some(item => item.id === id && item.status === 'missing'
              && item.canInstall && (!item.actions || item.actions.install?.available === true)))) throw new Error('Select missing installable CLIs');
          batchPending = true; stopBatch = false;
          const rows = ids.map(id => ({ id, status: 'queued' }));
          const publish = status => state.set({ batch: { status:status==='running'&&stopBatch?'stopping':status, items: rows.map(row => ({ ...row })) } });
          publish('running');
          try {
            for (const row of rows) {
              if (stopBatch) break;
              row.status = 'installing'; publish('running');
              try {
                const outcome = await this.mutate({ action: 'install', harness: row.id }, false, batchToken);
                const snapshot = state.getSnapshot();
                const item = snapshot.data?.items.find(item => item.id === row.id);
                if (outcome.kind === 'configured') row.status = 'installed';
                else if (snapshot.status === 'ready' && item && ['found', 'configured'].includes(item.status)) row.status = 'skipped';
                else throw new Error('Refresh CLI connections before retrying this download');
              } catch {
                row.status = state.getSnapshot().status === 'unknown' ? 'unknown' : 'failed';
                publish('failed');
                return state.getSnapshot().batch;
              }
              publish('running');
            }
            publish(stopBatch ? 'stopped' : 'completed');
            return state.getSnapshot().batch;
          } finally { batchPending = false; }
        },
        stopDownloads() {
          if (!batchPending) return;
          stopBatch = true;
          state.set({ batch: { ...state.getSnapshot().batch, status: 'stopping' } });
        },
        configure(harnessId) { return this.mutate({ harness: harnessId }); },
      };
    }
    const sharedConnections = createConnectionActions((...args) => fetch(...args));
    function connectionActionView(harness, state) {
      if (!harness || harness.id === 'native' || harness.available !== false) return null;
      if (state.status === 'loading' || state.status === 'working' || state.status === 'busy') return { mode: 'busy' };
      if (state.status === 'unknown' || state.status === 'error') return { mode: 'diagnostics' };
      if (state.status !== 'ready') return null;
      const item = state.data?.items.find(row => row.id === harness.id);
      if (!item) return { mode: 'diagnostics' };
      if (item.status === 'found' && (!item.actions || item.actions.configure?.available === true)) return { mode: 'configure' };
      if (item.status === 'missing' && item.canInstall && (!item.actions || item.actions.install?.available === true)) return { mode: 'install' };
      return { mode: 'diagnostics' };
    }
    function openConnectionDiagnostics() {
      window.dispatchEvent(new window.CustomEvent(MANAGEMENT_OPEN_EVENT, { detail: { tab: 'connections' } }));
    }
    function remoteValue(result) {
      if (!result?.ok) {
        const error = new Error(errorText(result?.error));
        error.refused = true;
        throw error;
      }
      return result.value;
    }
    function selectionKey(selection) {
      return selection ? JSON.stringify([selection.provider, selection.model]) : '';
    }
    function modelRows(groups) {
      return groups.flatMap(group => (group.models || []).map(model => ({ group, model, key: selectionKey({ provider: group.id, model: model.id }) })));
    }
    function modelSelection(state, key) {
      const row = modelRows(state.groups).find(item => item.key === key);
      if (!row || row.model.available === false) throw new Error('Model is unavailable');
      const effort = selectionKey(state.current) === key
        ? state.current.reasoningEffort ?? row.model.reasoning?.defaultEffort
        : row.model.reasoning?.defaultEffort;
      const serviceTier = row.group.id === 'codex'
        ? selectionKey(state.current) === key && state.current.serviceTier === 'priority' && row.model.fastServiceTier === 'priority'
          ? 'priority' : null
        : undefined;
      return { provider: row.group.id, model: row.model.id,
        ...(effort === undefined ? {} : { reasoningEffort: effort }),
        ...(serviceTier === undefined ? {} : { serviceTier }) };
    }
    // DSH releases browser-owned drafts with their old SessionInputShell, so
    // carry File references and create new draft ids after the new input scope mounts.
    function createDraftRebinder(ctx, onRestoreError = () => {}, onRestoreSuccess = () => {}) {
      const conversation = ctx.conversation || ctx.uiConversation;
      const resolveDraftAttachments = conversation && typeof conversation.resolveDraftAttachments === 'function'
        ? conversation.resolveDraftAttachments.bind(conversation) : null;
      const createDrafts = conversation && typeof conversation.createDrafts === 'function'
        ? conversation.createDrafts.bind(conversation) : null;
      const releaseDrafts = conversation && typeof conversation.releaseDraftAttachments === 'function'
        ? conversation.releaseDraftAttachments.bind(conversation) : null;
      const openSession = ctx.uiWorkspace && typeof ctx.uiWorkspace.openSession === 'function'
        ? ctx.uiWorkspace.openSession.bind(ctx.uiWorkspace) : null;
      const supported = Boolean(resolveDraftAttachments && createDrafts && releaseDrafts && openSession);
      const pending = new Map();
      const listeners = new Set();
      let restoreVersion = 0;
      const notifyRestore = () => {
        restoreVersion++;
        for (const listener of listeners) listener();
      };
      return {
        supported,
        getRestoreVersion: () => restoreVersion,
        subscribeRestore(listener) { listeners.add(listener); return () => listeners.delete(listener); },
        async capture(sessionId, input) {
          if (!supported) throw new Error('DSH draft rebinding is unavailable in this version');
          if (!input || !Array.isArray(input.attachmentIds)) throw new Error('DSH input state is unavailable');
          const attachmentIds = input.attachmentIds.filter(id => typeof id === 'string' && id.length > 0);
          const attachments = resolveDraftAttachments(attachmentIds);
          if (!Array.isArray(attachments) || attachments.length !== attachmentIds.length || attachments.some(item => !item?.file)) {
            throw new Error('One or more DSH draft files are no longer available');
          }
          return { sessionId, files: attachments.map(item => item.file) };
        },
        restore(receipt) {
          if (!supported) return Promise.reject(new Error('DSH attachment rebind is unavailable in this version'));
          if (!receipt || typeof receipt.sessionId !== 'string' || !Array.isArray(receipt.files)) return Promise.reject(new Error('Invalid DSH draft receipt'));
          if (pending.has(receipt.sessionId)) return Promise.reject(new Error('A draft restore is already pending'));
          if (receipt.files.length === 0) {
            return Promise.resolve().then(() => openSession(receipt.sessionId)).then(() => {
              onRestoreSuccess(receipt.sessionId);
            }, error => {
              onRestoreError(receipt.sessionId, error);
              throw error;
            });
          }
          let resolve, reject;
          const operation = new Promise((yes, no) => { resolve = yes; reject = no; });
          const timer = setTimeout(() => {
            if (pending.get(receipt.sessionId)?.operation !== operation) return;
            pending.delete(receipt.sessionId);
            const error = new Error('DSH input scope did not rebind after opening the Session');
            onRestoreError(receipt.sessionId, error);
            reject(error);
          }, 15000);
          pending.set(receipt.sessionId, { receipt, operation, resolve, reject, timer });
          const fail = error => {
            if (pending.get(receipt.sessionId)?.operation !== operation) return;
            clearTimeout(timer);
            pending.delete(receipt.sessionId);
            onRestoreError(receipt.sessionId, error);
            reject(error);
          };
          try {
            Promise.resolve(openSession(receipt.sessionId)).then(() => {
              if (pending.get(receipt.sessionId)?.operation !== operation) return;
              pending.get(receipt.sessionId).ready = true;
              notifyRestore();
            }, fail);
          } catch (error) {
            fail(error);
          }
          return operation;
        },
        complete(sessionId, binding, input, inputActions) {
          const task = pending.get(sessionId);
          if (!task?.ready || !binding || ctx.sessions.binding(sessionId) !== binding) return false;
          pending.delete(sessionId);
          clearTimeout(task.timer);
          Promise.resolve().then(async () => {
            if (!input || !Array.isArray(input.attachmentIds)) throw new Error('DSH input state is unavailable after navigation');
            const currentIds = input.attachmentIds.filter(id => typeof id === 'string' && id.length > 0);
            const currentAttachments = resolveDraftAttachments(currentIds);
            if (!Array.isArray(currentAttachments) || currentAttachments.length !== currentIds.length || currentAttachments.some(item => !item?.file)) {
              throw new Error('One or more current DSH draft files are no longer available');
            }
            const filesToRestore = task.receipt.files.filter(file => !currentAttachments.some(item => item.file === file));
            if (filesToRestore.length === 0) return;
            if (typeof inputActions?.addAttachments !== 'function') {
              throw new Error('DSH attachment actions are unavailable in this version');
            }
            const binding = ctx.sessions.binding(sessionId);
            if (!binding) throw new Error('DSH Session binding is unavailable after navigation');
            const uploadImages = binding.session.getSnapshot().subagent === null;
            const attachments = createDrafts(sessionId, filesToRestore, uploadImages);
            if (!Array.isArray(attachments) || attachments.length !== filesToRestore.length || attachments.some(item => typeof item?.id !== 'string')) {
              if (Array.isArray(attachments)) releaseDrafts(attachments);
              throw new Error('DSH could not restore every draft attachment');
            }
            const ids = attachments.map(item => item.id);
            try {
              if (!inputActions.addAttachments(ids)) throw new Error('DSH input scope refused the draft attachments');
            } catch (error) {
              try { releaseDrafts(attachments); } catch {}
              throw error;
            }
          }).then(() => {
            onRestoreSuccess(sessionId);
            task.resolve();
          }, error => {
            onRestoreError(sessionId, error);
            task.reject(error);
          });
          return task.operation;
        },
        dispose() {
          for (const [sessionId, task] of pending) {
            clearTimeout(task.timer);
            task.reject(new Error('DSH draft rebinding stopped'));
            pending.delete(sessionId);
          }
          listeners.clear();
        },
      };
    }
    function modelsAvailable(state) {
      return state.host?.harnesses.some(harness => harness.id === state.host.session.harnessId && harness.available === true) && state.groups.length > 0;
    }
    function createTransport(fetcher) {
      return async function request(body, signal) {
        const query = `sessionId=${encodeURIComponent(body.sessionId)}${body.view ? `&view=${encodeURIComponent(body.view)}` : ''}` +
          `${body.turn === undefined ? '' : `&turn=${encodeURIComponent(body.turn)}`}` +
          `${body.fileId ? `&fileId=${encodeURIComponent(body.fileId)}` : ''}`;
        const response = await fetcher(body.action ? ENDPOINT : `${ENDPOINT}?${query}`, {
          credentials: 'same-origin', cache: 'no-store', signal,
          ...(body.action ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}),
        });
        const value = await response.json();
        if (!response.ok || value?.ok === false) {
          const error = new Error(errorText(value?.error || value));
          error.refused = response.status >= 400 && response.status < 500 && value?.error?.code !== 'local-harness/rollback-failed';
          throw error;
        }
        return value?.ok === true ? value.value : value;
      };
    }
    function validFileChangePath(value) {
      return typeof value === 'string' && value.length > 0 && value.length <= 2048 && !/[\0\r\n]/u.test(value);
    }
    function validFileChangeSummary(value, sessionId) {
      return value && typeof value === 'object' && !Array.isArray(value) &&
        value.sessionId === sessionId && typeof value.harnessId === 'string' &&
        typeof value.truncated === 'boolean' && Array.isArray(value.turns) && value.turns.length <= 50 &&
        value.turns.every(turn => turn && Number.isSafeInteger(turn.turn) && turn.turn > 0 &&
          Number.isSafeInteger(turn.updatedAtMs) && turn.updatedAtMs >= 0 &&
          ['running', 'completed', 'failed', 'cancelled'].includes(turn.status) &&
          Array.isArray(turn.files) && turn.files.length <= 100 &&
          turn.files.every(file => file && /^[a-f0-9]{64}$/u.test(file.fileId) &&
            validFileChangePath(file.path) && ['add', 'update', 'delete'].includes(file.kind) &&
            ['inProgress', 'completed'].includes(file.status) &&
            Number.isSafeInteger(file.itemCount) && file.itemCount > 0 && file.itemCount <= 100));
    }
    function validFileChangeDetail(value, sessionId, turn, fileId) {
      return value && typeof value === 'object' && !Array.isArray(value) &&
        value.sessionId === sessionId && typeof value.harnessId === 'string' &&
        value.turn === turn && value.fileId === fileId && Array.isArray(value.items) && value.items.length <= 100 &&
        value.items.every(item => item && typeof item.itemId === 'string' && item.itemId.length > 0 &&
          ['inProgress', 'completed'].includes(item.status) && Array.isArray(item.files) &&
          item.files.length > 0 && item.files.length <= 100 && item.files.every(file =>
            validFileChangePath(file.path) && ['add', 'update', 'delete'].includes(file.kind) &&
            (file.movePath === undefined || validFileChangePath(file.movePath)) &&
            typeof file.diff === 'string' && file.diff.length <= 200000));
    }
    function createFileChangesDirectory(sessionId, request, intervalMs = 2000) {
      const state = store({ status: 'idle', data: null, error: null, details: {} });
      const detailRequests = new Map();
      let generation = 0;
      let controller = null;
      let timer = null;
      let pending = null;
      let active = false;
      let disposed = false;
      const refresh = () => {
        if (disposed || !active) return Promise.resolve(null);
        if (pending) return pending;
        const current = generation;
        if (!state.getSnapshot().data) state.set({ status: 'loading', error: null });
        const operation = Promise.resolve().then(() => request({ sessionId, view: 'file-changes' }, controller?.signal)).then(value => {
          if (!validFileChangeSummary(value, sessionId)) throw new Error('Invalid file change response');
          if (disposed || current !== generation) return null;
          state.set({ status: 'ready', data: value, error: null });
          return value;
        }).catch(error => {
          if (!disposed && current === generation) state.set({
            status: state.getSnapshot().data ? 'ready' : 'error',
            error: errorText(error),
          });
          throw error;
        }).finally(() => { if (pending === operation) pending = null; });
        pending = operation;
        return operation;
      };
      const start = () => {
        if (disposed || active) return;
        active = true;
        generation++;
        controller = new AbortController();
        refresh().catch(() => {});
        timer = setInterval(() => refresh().catch(() => {}), intervalMs);
      };
      const stop = () => {
        if (!active) return;
        active = false;
        generation++;
        if (timer !== null) clearInterval(timer);
        timer = null;
        controller?.abort();
        controller = null;
        pending = null;
        detailRequests.clear();
      };
      const loadFile = (turn, fileId) => {
        if (!active || disposed) return Promise.resolve(null);
        const key = `${turn}:${fileId}`;
        const currentDetail = state.getSnapshot().details[key];
        if (currentDetail?.status === 'ready') return Promise.resolve(currentDetail.data);
        if (detailRequests.has(key)) return detailRequests.get(key);
        const current = generation;
        state.set({ details: { ...state.getSnapshot().details, [key]: { status: 'loading', data: null, error: null } } });
        const operation = Promise.resolve().then(() => request({ sessionId, view: 'file-change', turn, fileId }, controller?.signal))
          .then(value => {
            if (!validFileChangeDetail(value, sessionId, turn, fileId)) throw new Error('Invalid file detail response');
            if (disposed || current !== generation) return null;
            state.set({ details: { ...state.getSnapshot().details, [key]: { status: 'ready', data: value, error: null } } });
            return value;
          }).catch(error => {
            if (!disposed && current === generation) {
              state.set({ details: { ...state.getSnapshot().details, [key]: { status: 'error', data: null, error: errorText(error) } } });
            }
            throw error;
          }).finally(() => detailRequests.delete(key));
        detailRequests.set(key, operation);
        return operation;
      };
      return {
        sessionId,
        getSnapshot: state.getSnapshot,
        subscribe: state.subscribe,
        refresh,
        loadFile,
        start,
        stop,
        dispose() { if (disposed) return; stop(); disposed = true; },
      };
    }
    const identityCache = new Map();
    const identityRequests = new Map();
    const identityVersions = new Map();
    const identityListeners = new Map();
    const readSessionIdentity = sessionId => {
      const version = identityVersions.get(sessionId) || 0;
      const cached = identityCache.get(sessionId);
      if (cached && cached.expiresAt > Date.now()) return Promise.resolve(cached.value);
      const pending = identityRequests.get(sessionId);
      if (pending?.version === version) return pending.promise;
      const operation = createTransport(fetch)({ sessionId, view: 'identity' }).then(value => {
        if ((identityVersions.get(sessionId) || 0) !== version) return readSessionIdentity(sessionId);
        identityCache.set(sessionId, { value, expiresAt: Date.now() + 60000 });
        return value;
      }).finally(() => {
        if (identityRequests.get(sessionId)?.promise === operation) identityRequests.delete(sessionId);
      });
      identityRequests.set(sessionId, { version, promise: operation });
      return operation;
    };
    const subscribeSessionIdentity = (sessionId, listener) => {
      let listeners = identityListeners.get(sessionId);
      if (!listeners) identityListeners.set(sessionId, listeners = new Set());
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
        if (!listeners.size) identityListeners.delete(sessionId);
      };
    };
    const invalidateSessionIdentity = sessionId => {
      identityCache.delete(sessionId);
      identityVersions.set(sessionId, (identityVersions.get(sessionId) || 0) + 1);
      identityRequests.delete(sessionId);
      for (const listener of identityListeners.get(sessionId) || []) listener();
    };

    class WorkbenchDirectory {
      constructor({ sessionId, binding, remote, request, loadCatalog, workspace = null, addressed = false, draftRebinder = null, clearRestoreError = null, connections }) {
        this.id = sessionId;
        this.binding = binding;
        this.remote = remote;
        this.request = request;
        this.loadCatalog = loadCatalog;
        this.connections = connections;
        this.workspace = workspace;
        this.addressed = addressed;
        this.draftRebinder = draftRebinder;
        this.clearRestoreError = clearRestoreError;
        this.inputSnapshot = null;
        this.generation = 0;
        this.disposed = false;
        this.projected = binding?.session.projections.faceOf('modelSelection');
        this.state = store({ status: 'idle', host: null, groups: [], failures: [], current: null, pending: null, error: null, unknown: false,
          usageStatus: 'idle', usage: null, usageError: null });
        this.getSnapshot = this.state.getSnapshot;
        this.subscribe = this.state.subscribe;
        this.unsubscribers = [];
        if (this.projected) this.unsubscribers.push(this.projected.subscribe(() => this.syncSelection()));
        if (binding?.session.subscribe) this.unsubscribers.push(binding.session.subscribe(() => this.syncBlank()));
      }
      async startHarness(harnessId, presetId) {
        if (!this.remote || typeof this.remote.create !== 'function' ||
            !this.workspace || typeof this.workspace.openSession !== 'function') {
          throw new Error('New CLI Session creation is unavailable; the current Session was not changed');
        }
        if (typeof presetId !== 'string' || !presetId) throw new Error('Harness preset is unavailable');
        const cwd = this.binding?.session?.header?.cwd;
        const workspaceId = this.getSnapshot().host?.session?.workspaceId;
        const response = await this.remote.create({
          ...(typeof workspaceId === 'string' && workspaceId ? { workspaceId } :
            typeof cwd === 'string' && cwd ? { cwd } : {}),
          agentPreset: presetId,
        });
        const created = remoteValue(response);
        if (typeof created?.sessionId !== 'string' || !created.sessionId) {
          throw new Error('DSH did not return the new CLI Session identity');
        }
        this.workspace.openSession(created.sessionId);
        return created;
      }
      loadConnections(force = false) {
        return this.connections.load(force);
      }
      async configureHarness(harnessId) {
        const result = await this.connections.configure(harnessId);
        if (result.kind === 'configured') await this.load(true);
        return result;
      }
      syncSelection() {
        if (this.disposed || this.state.getSnapshot().host?.session.harnessId !== 'native') return;
        const selected = this.projected?.getSnapshot()?.next;
        if (selected) this.state.set({ current: selected });
      }
      syncBlank() {
        if (this.disposed) return;
        const state = this.state.getSnapshot();
        const blank = this.binding.session.getSnapshot().blank;
        if (state.host?.session && blank === false && state.host.session.canSwitch) {
          this.state.set({ host: { ...state.host, session: { ...state.host.session, blank: false, canSwitch: false } } });
        }
      }
      async load(force = false) {
        if (this.pendingMutation) {
          return this.pendingMutation.catch(() => {}).then(() => force || this.getSnapshot().status === 'idle' ? this.read(true) : this.getSnapshot());
        }
        return this.read(force);
      }
      async loadUsage(force = false) {
        if (this.disposed) throw new Error('Session closed');
        if (!force && this.usagePending) return this.usagePending;
        const generation = (this.usageGeneration || 0) + 1;
        this.usageGeneration = generation;
        this.usageController?.abort();
        const controller = this.usageController = new AbortController();
        this.state.set({ usageStatus: 'loading', usageError: null });
        const operation = Promise.resolve().then(async () => {
          try {
            const usage = await this.request({ sessionId: this.id, view: 'usage' }, controller.signal);
            if (!validUsageSnapshot(usage)) {
              throw new Error('Invalid native usage response');
            }
            if (this.disposed || generation !== this.usageGeneration) return this.getSnapshot().usage;
            this.state.set({ usageStatus: 'ready', usage, usageError: null });
            return usage;
          } catch (error) {
            if (!this.disposed && generation === this.usageGeneration) {
              this.state.set({ usageStatus: 'error', usageError: errorText(error) });
            }
            throw error;
          } finally {
            if (generation === this.usageGeneration) this.usagePending = null;
          }
        });
        this.usagePending = operation;
        return operation;
      }
      async read(force = false) {
        if (this.disposed) throw new Error('Session closed');
        if (this.addressed) throw new Error('Model selection is unavailable for subagent sessions');
        if (!force && this.inflight) return this.inflight;
        if (!force && this.getSnapshot().status === 'ready') return this.getSnapshot();
        const generation = ++this.generation;
        this.controller?.abort();
        const controller = this.controller = new AbortController();
        this.state.set({ status: 'loading', error: null });
        const operation = (async () => {
          try {
            const host = await this.request({ sessionId: this.id }, controller.signal);
            if (host.session?.id !== this.id || !Array.isArray(host.harnesses)) throw new Error('Invalid workbench session response');
            const catalog = host.session.harnessId === 'native' ? await this.loadCatalog(force) : (host.models || { groups: [], failures: [] });
            if (this.disposed || generation !== this.generation) return this.getSnapshot();
            const projected = host.session.harnessId === 'native' ? this.projected?.getSnapshot()?.next : null;
            for (const row of host.harnesses || []) if (row.catalog?.id === row.id) brandCatalog.set(row.id,row.catalog);
            this.state.set({ status: 'ready', host, groups: catalog.groups || [], failures: catalog.failures || [],
              current: host.selected || projected || catalog.default || null, error: null, unknown: false, pending: null });
            this.syncBlank();
            return this.getSnapshot();
          } catch (error) {
            if (!this.disposed && generation === this.generation) this.state.set({ status: 'error', error: errorText(error) });
            throw error;
          } finally {
            if (generation === this.generation) this.inflight = null;
          }
        })();
        this.inflight = operation;
        return operation;
      }
      async mutate(kind, payload) {
        if (this.disposed || this.addressed || this.getSnapshot().status !== 'ready' || this.pendingMutation) throw new Error('Refresh the session before selecting');
        const state = this.getSnapshot();
        if (kind === 'switch' && !state.host.session.canSwitch) throw new Error(state.host.session.reason || 'Harness is fixed after the first message');
        if (kind === 'switch') this.clearRestoreError?.(this.id);
        const generation = ++this.generation;
        this.controller?.abort();
        this.state.set({ status: 'selecting', pending: { kind, ...payload }, error: null });
        const operation = Promise.resolve().then(async () => {
          try {
            const draftReceipt = kind === 'switch' && this.draftRebinder
              ? await this.draftRebinder.capture(this.id, this.inputSnapshot) : null;
            if (kind === 'model' && state.host.session.harnessId === 'native') {
              remoteValue(await this.remote.selectModel({ sessionId: this.id, ...payload }));
            } else {
              try {
                await this.request({ action: kind, sessionId: this.id, ...payload });
              } catch (error) {
                if (kind === 'switch' && !error?.refused) invalidateSessionIdentity(this.id);
                throw error;
              }
              if (kind === 'switch') invalidateSessionIdentity(this.id);
            }
            if (kind === 'switch' && draftReceipt) {
              await this.draftRebinder.restore(draftReceipt);
            }
          } catch (error) {
            if (!this.disposed && generation === this.generation) this.state.set({ status: error.refused ? 'ready' : 'error', pending: null, error: errorText(error), unknown: !error.refused });
            throw error;
          }
          if (!this.disposed) {
            try { await this.read(true); }
            catch (error) { if (!this.disposed) this.state.set({ unknown: true, pending: null }); throw error; }
          }
        });
        this.pendingMutation = operation;
        try { await operation; }
        finally { if (this.pendingMutation === operation) this.pendingMutation = null; }
      }
      selectHarness(harnessId, presetId, input) {
        const harness = this.getSnapshot().host?.harnesses.find(item => item.id === harnessId);
        const preset = harness?.presets?.find(item => item.id === presetId);
        if (!harness?.available || preset?.available === false || (presetId !== undefined && !preset)) return Promise.reject(new Error(harness?.reason || preset?.reason || 'Harness is unavailable'));
        this.inputSnapshot = input;
        return this.mutate('switch', { harnessId, ...(presetId === undefined ? {} : { presetId }) });
      }
      async selectModel(selection) {
        if (!modelsAvailable(this.getSnapshot())) throw new Error('Model capabilities are unavailable');
        const candidate = modelSelection(this.getSnapshot(), selectionKey(selection));
        const row = modelRows(this.getSnapshot().groups).find(item => item.key === selectionKey(selection));
        if (selection.reasoningEffort !== undefined && !row.model.reasoning?.efforts?.some(item => item.id === selection.reasoningEffort)) throw new Error('Thinking effort is unavailable');
        if (selection.serviceTier !== undefined && selection.serviceTier !== null && selection.serviceTier !== row.model.fastServiceTier) throw new Error('Fast mode is unavailable for this model');
        return this.mutate('model', { ...candidate, ...selection });
      }
      reset() {
        ++this.generation;
        this.controller?.abort();
        this.inflight = null;
        this.usageController?.abort();
        this.usageGeneration = (this.usageGeneration || 0) + 1;
        this.usagePending = null;
        this.state.set({ status: 'idle', host: null, groups: [], failures: [], current: null, pending: null, error: null, unknown: false,
          usageStatus: 'idle', usage: null, usageError: null });
      }
      dispose() {
        this.disposed = true;
        ++this.generation;
        this.controller?.abort();
        this.usageController?.abort();
        this.usageGeneration = (this.usageGeneration || 0) + 1;
        this.unsubscribers.forEach(dispose => dispose());
      }
      setRestoreError(error) {
        if (!this.disposed) this.state.set({ status: 'ready', pending: null, error: errorText(error), unknown: false });
      }
    }

    function createDirectories(ctx, request, connections = sharedConnections) {
      const byBinding = new WeakMap();
      const active = new Set();
      const restoreErrors = new Map();
      const reportRestoreError = (id, error) => {
        restoreErrors.set(id, errorText(error));
        for (const directory of active) if (directory.id === id) directory.setRestoreError(error);
      };
      const clearRestoreError = id => restoreErrors.delete(id);
      const draftRebinder = createDraftRebinder(ctx, reportRestoreError, clearRestoreError);
      let catalog;
      let catalogOperation;
      let generation = 0;
      const loadCatalog = async force => {
        if (!force && catalog) return catalog;
        if (catalogOperation) return catalogOperation;
        const current = generation;
        const operation = Promise.resolve().then(() => ctx.remote.session.modelCatalog()).then(remoteValue).then(value => {
          if (current !== generation) return loadCatalog(false);
          catalog = value;
          return value;
        }).finally(() => { if (catalogOperation === operation) catalogOperation = null; });
        catalogOperation = operation;
        return operation;
      };
      return {
        forSession(id) {
          const binding = ctx.sessions.binding(id);
          const scope = ctx.sessions.scope(id);
          if (!binding || !scope) throw new Error('Session is not open');
          if (byBinding.has(binding)) return byBinding.get(binding);
          const directory = new WorkbenchDirectory({ sessionId: id, binding, remote: ctx.remote.session, request, workspace: ctx.uiWorkspace, loadCatalog, connections,
            addressed: ctx.sessions.subagentAddress(id) !== undefined, draftRebinder, clearRestoreError });
          byBinding.set(binding, directory);
          active.add(directory);
          scope.effect(() => () => { directory.dispose(); active.delete(directory); byBinding.delete(binding); }, 'workbench session directory');
          return directory;
        },
        refresh(reset = false) {
          generation++;
          catalog = null;
          catalogOperation = null;
          for (const directory of active) {
            if (reset) directory.reset();
            directory.load(true).catch(() => {});
          }
        },
        getDraftRestoreVersion: draftRebinder.getRestoreVersion,
        subscribeDraftRestore: draftRebinder.subscribeRestore,
        completeDraftRestore(sessionId, binding, input, inputActions) { return draftRebinder.complete(sessionId, binding, input, inputActions); },
        connections,
        dispose() { for (const directory of active) directory.dispose(); active.clear(); draftRebinder.dispose(); },
      };
    }

    const baseControl = { font: 'inherit', fontSize: 12, lineHeight: '20px', color: 'var(--dsw-alias-label-primary)',
      background: 'transparent', border: '1px solid var(--dsw-alias-border-l2)', borderRadius: 6, padding: '4px 8px', minHeight: 30, maxWidth: '100%', letterSpacing: 0 };
    const iconButton = { ...baseControl, width: 30, height: 30, padding: 4, flexShrink: 0, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' };
    const errorStyle = { marginTop: 4, fontSize: 12, color: 'var(--dsw-alias-state-error-primary)', overflowWrap: 'anywhere', maxWidth: 360 };
    const emptyStore = store({ status: 'idle', host: null, groups: [], failures: [], current: null, pending: null, error: null });
    function useDirectory(directory) {
      const source = directory || emptyStore;
      const state = React.useSyncExternalStore(source.subscribe, source.getSnapshot, source.getSnapshot);
      React.useEffect(() => { directory?.load().catch(() => {}); }, [directory]);
      return state;
    }
    const emptyTargetSource = {
      getSnapshot: () => EMPTY_FILE_CHANGES_VIEW,
      subscribe: () => () => {},
    };
    function FileChangesDiff({ diff }) {
      const lines = diff.split('\n');
      return h('pre', { style: {
        margin: 0, padding: '8px 10px', maxWidth: '100%', overflow: 'auto',
        border: '1px solid var(--dsw-alias-border-l2)', borderRadius: 4,
        background: 'var(--dsw-alias-bg-sunken)', fontFamily: 'var(--dsw-alias-font-mono, monospace)',
        fontSize: 12, lineHeight: '18px', whiteSpace: 'pre',
      } }, ...lines.map((line, index) => h('span', {
        key: index,
        style: { color: line.startsWith('+') ? 'var(--dsw-alias-state-success-primary)' :
          line.startsWith('-') ? 'var(--dsw-alias-state-error-primary)' : 'inherit' },
      }, `${line}${index < lines.length - 1 ? '\n' : ''}`)));
    }
    function FileChangesView({ sessionId, directory, targetSource, cancel, t }) {
      const target = targetSource || emptyTargetSource;
      React.useSyncExternalStore(target.subscribe, target.getSnapshot, target.getSnapshot);
      const source = directory || emptyStore;
      const state = React.useSyncExternalStore(source.subscribe, source.getSnapshot, source.getSnapshot);
      React.useEffect(() => {
        directory?.start();
        return () => { directory?.stop(); cancel?.(); };
      }, [directory]);
      const turnLabel = turn => t('fileChangeTurn').replace('{turn}', String(turn));
      const kindLabel = kind => t(`fileChange${kind[0].toUpperCase()}${kind.slice(1)}`);
      const renderFile = (turn, file) => {
        const key = `${turn.turn}:${file.fileId}`;
        const detail = state.details[key];
        const load = () => directory?.loadFile(turn.turn, file.fileId).catch(() => {});
        return h('details', {
          key: file.fileId, onToggle: event => { if (event.currentTarget.open) load(); },
          style: { padding: '8px 0', borderBottom: '1px solid var(--dsw-alias-border-l2)', minWidth: 0 },
        },
        h('summary', { style: { display: 'grid', gridTemplateColumns: 'minmax(0,1fr) auto', gap: 10, alignItems: 'center', cursor: 'pointer' } },
          h('span', { style: { minWidth: 0, overflowWrap: 'anywhere', fontFamily: 'var(--dsw-alias-font-mono, monospace)', fontSize: 12 } }, file.path),
          h('span', { style: { display: 'flex', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 8, fontSize: 11, color: 'var(--dsw-alias-label-secondary)' } },
            h('span', null, kindLabel(file.kind)),
            file.status === 'inProgress' ? h('span', { role: 'status' }, t('fileChangeInProgress')) : null,
            file.itemCount > 1 ? h('span', null, `×${file.itemCount}`) : null)),
        detail?.status === 'loading' ? h('div', { role: 'status', style: { padding: '8px 0', fontSize: 12, color: 'var(--dsw-alias-label-secondary)' } }, t('fileChangeDetailsLoading')) : null,
        detail?.status === 'error' ? h('div', { role: 'alert', style: errorStyle }, t('fileChangeDetailsFailed')) : null,
        detail?.status === 'ready' ? detail.data.items.flatMap(item => item.files.map((entry, index) =>
          h('div', { key: `${item.itemId}:${index}`, style: { paddingTop: 8, minWidth: 0 } },
            h('div', { style: { paddingBottom: 4, fontSize: 11, color: 'var(--dsw-alias-label-secondary)', overflowWrap: 'anywhere' } },
              item.status === 'inProgress' ? t('fileChangeInProgress') : t('fileChangeCompleted')),
            entry.diff ? h(FileChangesDiff, { diff: entry.diff }) : h('div', { role: 'status', style: { fontSize: 12 } }, t('fileChangeNoDiff'))))) : null);
      };
      const turns = state.data?.turns ?? [];
      return h('section', { style: {
        display: 'flex', flexDirection: 'column', minWidth: 0, minHeight: 0, height: '100%',
        overflow: 'auto', padding: '12px 16px', color: 'var(--dsw-alias-label-primary)',
      } },
      h('header', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingBottom: 10 } },
        h('h2', { style: { margin: 0, fontSize: 14, lineHeight: '20px', fontWeight: 600 } }, t('fileChanges')),
        h('button', { type: 'button', title: t('refresh'), 'aria-label': t('refresh'), style: iconButton,
          disabled: !directory || state.status === 'loading', onClick: () => directory?.refresh().catch(() => {}) },
        h(IconRefreshOutlineRegular, { width: 16, height: 16, 'aria-hidden': true }))),
      state.status === 'loading' && !state.data ? h('div', { role: 'status', style: { padding: '12px 0', color: 'var(--dsw-alias-label-secondary)', fontSize: 12 } }, t('fileChangesLoading')) : null,
      state.status === 'error' && !state.data ? h('div', { role: 'alert', style: errorStyle }, t('fileChangesFailed')) : null,
      state.error && state.data ? h('div', { role: 'status', style: { ...errorStyle, margin: '0 0 8px' } }, t('fileChangesFailed')) : null,
      state.data?.truncated ? h('div', { role: 'note', style: { padding: '4px 0 8px', color: 'var(--dsw-alias-label-secondary)', fontSize: 11 } }, t('fileChangesTruncated')) : null,
      state.data && turns.length === 0 ? h('div', { role: 'status', style: { padding: '12px 0', color: 'var(--dsw-alias-label-secondary)', fontSize: 12 } }, t('fileChangesEmpty')) : null,
      ...turns.map(turn => h('section', { key: turn.turn, style: { minWidth: 0, padding: '8px 0 12px', borderTop: '1px solid var(--dsw-alias-border-l2)' } },
        h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, paddingBottom: 3 } },
          h('h3', { style: { margin: 0, fontSize: 12, lineHeight: '18px', fontWeight: 600 } }, turnLabel(turn.turn)),
          turn.status === 'running' ? h('span', { role: 'status', style: { fontSize: 11, color: 'var(--dsw-alias-label-secondary)' } }, t('fileChangeInProgress')) : null),
        ...turn.files.map(file => renderFile(turn, file)))));
    }
    function display(value, fallback, resolveText) {
      if (typeof value === 'string') return value;
      return value ? resolveText(value) : fallback;
    }
    function Status({ state, t }) {
      return state.error ? h('div', { role: 'alert', style: errorStyle }, state.unknown ? `${t('unknown')} ${state.error}` : state.error) : null;
    }
    function Refresh({ directory, state, t }) {
      return h('button', { type: 'button', title: t('refresh'), 'aria-label': t('refresh'), style: iconButton,
        disabled: !directory || state.status === 'loading' || state.status === 'selecting',
        onClick: () => directory.load(true).catch(() => {}),
      }, h(IconRefreshOutlineRegular, { width: 16, height: 16, 'aria-hidden': true }));
    }
    // Brand paths: LobeHub lobe-icons, MIT; see THIRD-PARTY-NOTICES.txt in the parent plugin.
    const brandPaths = {
      codex: 'M9.205 8.658v-2.26c0-.19.072-.333.238-.428l4.543-2.616c.619-.357 1.356-.523 2.117-.523 2.854 0 4.662 2.212 4.662 4.566 0 .167 0 .357-.024.547l-4.71-2.759a.797.797 0 00-.856 0l-5.97 3.473zm10.609 8.8V12.06c0-.333-.143-.57-.429-.737l-5.97-3.473 1.95-1.118a.433.433 0 01.476 0l4.543 2.617c1.309.76 2.189 2.378 2.189 3.948 0 1.808-1.07 3.473-2.76 4.163zM7.802 12.703l-1.95-1.142c-.167-.095-.239-.238-.239-.428V5.899c0-2.545 1.95-4.472 4.591-4.472 1 0 1.927.333 2.712.928L8.23 5.067c-.285.166-.428.404-.428.737v6.898zM12 15.128l-2.795-1.57v-3.33L12 8.658l2.795 1.57v3.33L12 15.128zm1.796 7.23c-1 0-1.927-.332-2.712-.927l4.686-2.712c.285-.166.428-.404.428-.737v-6.898l1.974 1.142c.167.095.238.238.238.428v5.233c0 2.545-1.974 4.472-4.614 4.472zm-5.637-5.303l-4.544-2.617c-1.308-.761-2.188-2.378-2.188-3.948A4.482 4.482 0 014.21 6.327v5.423c0 .333.143.571.428.738l5.947 3.449-1.95 1.118a.432.432 0 01-.476 0zm-.262 3.9c-2.688 0-4.662-2.021-4.662-4.519 0-.19.024-.38.047-.57l4.686 2.71c.286.167.571.167.856 0l5.97-3.448v2.26c0 .19-.07.333-.237.428l-4.543 2.616c-.619.357-1.356.523-2.117.523zm5.899 2.83a5.947 5.947 0 005.827-4.756C22.287 18.339 24 15.84 24 13.296c0-1.665-.713-3.282-1.998-4.448.119-.5.19-.999.19-1.498 0-3.401-2.759-5.947-5.946-5.947-.642 0-1.26.095-1.88.31A5.962 5.962 0 0010.205 0a5.947 5.947 0 00-5.827 4.757C1.713 5.447 0 7.945 0 10.49c0 1.666.713 3.283 1.998 4.448-.119.5-.19 1-.19 1.499 0 3.401 2.759 5.946 5.946 5.946.642 0 1.26-.095 1.88-.309a5.96 5.96 0 004.162 1.713z',
      claude: 'M4.709 15.955l4.72-2.647.08-.23-.08-.128H9.2l-.79-.048-2.698-.073-2.339-.097-2.266-.122-.571-.121L0 11.784l.055-.352.48-.321.686.06 1.52.103 2.278.158 1.652.097 2.449.255h.389l.055-.157-.134-.098-.103-.097-2.358-1.596-2.552-1.688-1.336-.972-.724-.491-.364-.462-.158-1.008.656-.722.881.06.225.061.893.686 1.908 1.476 2.491 1.833.365.304.145-.103.019-.073-.164-.274-1.355-2.446-1.446-2.49-.644-1.032-.17-.619a2.97 2.97 0 01-.104-.729L6.283.134 6.696 0l.996.134.42.364.62 1.414 1.002 2.229 1.555 3.03.456.898.243.832.091.255h.158V9.01l.128-1.706.237-2.095.23-2.695.08-.76.376-.91.747-.492.584.28.48.685-.067.444-.286 1.851-.559 2.903-.364 1.942h.212l.243-.242.985-1.306 1.652-2.064.73-.82.85-.904.547-.431h1.033l.76 1.129-.34 1.166-1.064 1.347-.881 1.142-1.264 1.7-.79 1.36.073.11.188-.02 2.856-.606 1.543-.28 1.841-.315.833.388.091.395-.328.807-1.969.486-2.309.462-3.439.813-.042.03.049.061 1.549.146.662.036h1.622l3.02.225.79.522.474.638-.079.485-1.215.62-1.64-.389-3.829-.91-1.312-.329h-.182v.11l1.093 1.068 2.006 1.81 2.509 2.33.127.578-.322.455-.34-.049-2.205-1.657-.851-.747-1.926-1.62h-.128v.17l.444.649 2.345 3.521.122 1.08-.17.353-.608.213-.668-.122-1.374-1.925-1.415-2.167-1.143-1.943-.14.08-.674 7.254-.316.37-.729.28-.607-.461-.322-.747.322-1.476.389-1.924.315-1.53.286-1.9.17-.632-.012-.042-.14.018-1.434 1.967-2.18 2.945-1.726 1.845-.414.164-.717-.37.067-.662.401-.589 2.388-3.036 1.44-1.882.93-1.086-.006-.158h-.055L4.132 18.56l-1.13.146-.487-.456.061-.746.231-.243 1.908-1.312-.006.006z',
    };
    function harnessDisplayName(harnessId,catalog) {
      return (catalog ?? brandCatalog.get(harnessId))?.name ??
        (harnessId === 'claude' ? 'Claude Code' : harnessId === 'codex' ? 'Codex' :
          harnessId === 'native' || harnessId === 'deepseek' ? 'DeepSeek Harness' : harnessId || 'Harness');
    }
    function hasHarnessMetadata(harnessId) {
      return brandCatalog.has(harnessId) || Object.hasOwn(brandPaths, harnessId) || harnessId === 'native' || harnessId === 'deepseek';
    }
    function HarnessMark({ harnessId, size = 16, catalog }) {
      const native = harnessId === 'native' || harnessId === 'deepseek';
      const brand = catalog ?? brandCatalog.get(harnessId);
      const label = harnessDisplayName(harnessId,catalog);
      const path = Object.hasOwn(brandPaths, harnessId) ? brandPaths[harnessId] : null;
      return h('span', { role: 'img', 'aria-label': label, title: label, 'data-harness-icon': harnessId,
        style: { display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: size, height: size, flex: 'none', lineHeight: 1,
          color: harnessId === 'claude' ? '#D97757' : 'var(--dsw-alias-label-primary)' } },
      path ? h('svg', { viewBox: '0 0 24 24', width: size, height: size, fill: 'currentColor', fillRule: 'evenodd', 'aria-hidden': true, focusable: false },
        h('path', { d: path }))
        : brand?.iconDataUrl?.startsWith('data:image/svg+xml,') ? h('img',{src:brand.iconDataUrl,width:size,height:size,alt:'','aria-hidden':true})
        : native ? h(IconAgentPresetOutlineRegular, { width: size, height: size, 'aria-hidden': true })
          : h('span', { 'aria-hidden': true, style: { fontSize: Math.round(size * 0.7) } }, label.slice(0, 1).toUpperCase()));
    }
    const DELEGATION_MENTION_PREFIX = 'dsh-harness://delegate.';
    function mentionTrigger(draft) {
      const match = /(?:^|\s)#([^\s#]*)$/u.exec(String(draft || ''));
      if (!match || /^\d/u.test(match[1] || '') || (match[1] || '').length > 32) return null;
      return { query: match[1] || '', start: String(draft).length - (match[1] || '').length - 1 };
    }
    function mentionTargets(harnesses, query, resolveText) {
      const needle = String(query || '').trim().toLocaleLowerCase();
      return (harnesses || [])
        .filter(item => item.id !== 'native' && item.testOnly !== true && item.available === true && item.presets?.some(preset => preset.available !== false))
        .map(item => {
          const preset = item.presets.find(entry => entry.available !== false) || item.presets[0];
          const label = display(preset?.name, preset?.id || item.name, resolveText) || display(item.name, item.id, resolveText) || item.id;
          const score = !needle ? 1 : label.toLocaleLowerCase().startsWith(needle) || item.id.startsWith(needle) ? 2
            : label.toLocaleLowerCase().includes(needle) ? 1 : 0;
          return score ? { harnessId: item.id, label, presetId: preset?.id, score } : null;
        })
        .filter(Boolean)
        .sort((left, right) => right.score - left.score);
    }
    function DelegationMentionOverlay({ directory, useInput, inputActions, t, resolveText }) {
      const input = typeof useInput === 'function' ? useInput(value => value) : null;
      const draft = input?.draft || '';
      const draftRev = input?.draftRev;
      const phase = input?.phase;
      const occurrences = input?.occurrences || [];
      const trigger = mentionTrigger(draft);
      const state = useDirectory(directory);
      const [errorRevision, setErrorRevision] = React.useState(null);
      const [selection, setSelection] = React.useState({ key: null, index: 0 });
      const [dismissed, setDismissed] = React.useState(null);
      const [focused, setFocused] = React.useState(false);
      const [composing, setComposing] = React.useState(false);
      const panel = React.useRef(null);
      const composition = React.useRef({ active: false, until: 0 });
      const current = React.useRef(null);
      const eligible = state.host?.session?.harnessId === 'native' && phase === 'plain' && occurrences.length === 0;
      const key = JSON.stringify([state.host?.session?.id, draftRev, trigger?.start, trigger?.query]);
      const rows = trigger ? mentionTargets(state.host?.harnesses, trigger.query, resolveText) : [];
      const activeIndex = selection.key === key ? Math.min(selection.index, Math.max(0, rows.length - 1)) : 0;
      const open = eligible && focused && !composing && Boolean(trigger) && rows.length > 0 && dismissed !== key;
      const editor = () => panel.current?.closest?.('[data-composer-card]')
        ?.querySelector?.('[data-composer-input][contenteditable="true"]');
      const validSpan = value => {
        const span = inputActions?.captureInsertion?.();
        return span && span.draftRev === value.draftRev && span.start === value.draft.length && span.end === value.draft.length ? span : null;
      };
      const choose = row => {
        const value = current.current;
        const root = panel.current;
        const inputEditor = editor();
        const activeElement = root?.ownerDocument?.activeElement;
        if (!value?.open || directory?.getSnapshot().host?.session?.harnessId !== 'native' ||
            !inputEditor || (!inputEditor.contains(activeElement) && !root.contains(activeElement)) ||
            composition.current.active || Date.now() < composition.current.until ||
            inputEditor.hasAttribute?.('data-composer-composing') ||
            !value.rows.some(item => item.harnessId === row.harnessId && item.presetId === row.presetId)) return;
        const span = validSpan(value);
        if (!span) {
          setErrorRevision(value.draftRev);
          return;
        }
        const carrier = `[@${row.label}](${DELEGATION_MENTION_PREFIX}${row.harnessId}) `;
        const accepted = inputActions.insertText(carrier, { start: value.trigger.start, end: value.draft.length, draftRev: span.draftRev });
        setErrorRevision(accepted ? null : value.draftRev);
        if (accepted) {
          value.open = false;
          setDismissed(value.key);
        }
      };
      current.current = { open, key, draft, draftRev, trigger, rows, activeIndex, choose };
      React.useEffect(() => {
        if (trigger && directory && state.status === 'idle') directory.load().catch(() => {});
      }, [trigger?.query, directory, state.status]);
      React.useEffect(() => {
        const root = panel.current;
        const ownerDocument = root?.ownerDocument;
        const view = ownerDocument?.defaultView;
        if (!eligible) {
          composition.current = { active: false, until: 0 };
          setFocused(false);
          setComposing(false);
          return;
        }
        if (!view) return;
        const inEditor = target => Boolean(target && editor()?.contains(target));
        const inMenu = target => Boolean(target && root.contains(target));
        const dismiss = () => {
          const value = current.current;
          if (!value?.open) return;
          value.open = false;
          setDismissed(value.key);
        };
        const focus = event => {
          const inside = inEditor(event.target) || inMenu(event.target);
          setFocused(inside);
          if (!inside) dismiss();
        };
        const blur = () => {
          dismiss();
          setFocused(false);
          composition.current = { active: false, until: 0 };
          setComposing(false);
        };
        const selectionChange = () => {
          if (current.current?.open && !validSpan(current.current)) dismiss();
        };
        const keyboard = event => {
          const value = current.current;
          if (!value?.open || directory?.getSnapshot().host?.session?.harnessId !== 'native' ||
              (!inEditor(event.target) && !inMenu(event.target)) || event.defaultPrevented ||
              event.isComposing || event.keyCode === 229 || composition.current.active ||
              Date.now() < composition.current.until || editor()?.hasAttribute?.('data-composer-composing') ||
              event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
          if (!validSpan(value)) {
            dismiss();
            return;
          }
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            value.activeIndex = (value.activeIndex + (event.key === 'ArrowDown' ? 1 : value.rows.length - 1)) % value.rows.length;
            setSelection({ key: value.key, index: value.activeIndex });
          } else if (event.key === 'Enter' || event.key === 'Tab') {
            value.choose(value.rows[value.activeIndex]);
          } else if (event.key === 'Escape') dismiss();
          else return;
          event.preventDefault();
          event.stopImmediatePropagation();
        };
        const compositionStart = event => {
          if (!inEditor(event.target)) return;
          composition.current.active = true;
          setComposing(true);
        };
        const compositionEnd = event => {
          if (!inEditor(event.target)) return;
          composition.current = { active: false, until: Date.now() + 10 };
          setComposing(false);
        };
        const pointer = event => { if (!inMenu(event.target)) dismiss(); };
        setFocused(inEditor(ownerDocument.activeElement) || inMenu(ownerDocument.activeElement));
        // Capture precedes the native composer submit handler; editor state is changed only through InputActions.
        view.addEventListener('keydown', keyboard, true);
        view.addEventListener('blur', blur);
        ownerDocument.addEventListener('focusin', focus, true);
        ownerDocument.addEventListener('selectionchange', selectionChange);
        ownerDocument.addEventListener('compositionstart', compositionStart, true);
        ownerDocument.addEventListener('compositionend', compositionEnd, true);
        ownerDocument.addEventListener('pointerdown', pointer, true);
        return () => {
          view.removeEventListener('keydown', keyboard, true);
          view.removeEventListener('blur', blur);
          ownerDocument.removeEventListener('focusin', focus, true);
          ownerDocument.removeEventListener('selectionchange', selectionChange);
          ownerDocument.removeEventListener('compositionstart', compositionStart, true);
          ownerDocument.removeEventListener('compositionend', compositionEnd, true);
          ownerDocument.removeEventListener('pointerdown', pointer, true);
          composition.current = { active: false, until: 0 };
        };
      }, [directory, inputActions, eligible]);
      React.useEffect(() => {
        if (open) panel.current?.querySelector?.('[aria-selected="true"]')?.scrollIntoView?.({ block: 'nearest' });
      }, [open, key, activeIndex]);
      if (!eligible) return null;
      return h('section', {
        ref: panel, role: 'listbox', 'aria-label': t('delegateTo'), hidden: !open,
        style: { position: 'absolute', left: 0, right: 0, bottom: 'calc(100% + 8px)', zIndex: 1000,
          pointerEvents: 'auto', display: open ? 'grid' : 'none', gap: 4, padding: 6, borderRadius: 8,
          background: 'var(--dsw-alias-bg-base)', color: 'var(--dsw-alias-label-primary)',
          border: '1px solid var(--dsw-alias-border-l2)', boxShadow: '0 8px 24px #0003',
          maxWidth: '100%', maxHeight: 'min(320px, 50vh)', overflowY: 'auto', boxSizing: 'border-box' },
      },
        h('div', { style: { fontSize: 12, padding: '2px 6px', color: 'var(--dsw-alias-label-secondary)' } }, t('delegateTo')),
        ...rows.map((row, index) => h('button', {
          key: row.harnessId, type: 'button', role: 'option', tabIndex: -1,
          'aria-label': `${t('delegateTo')}: ${row.label}`, 'aria-selected': index === activeIndex,
          onMouseDown: event => { if (event.button === 0) event.preventDefault(); },
          onPointerMove: () => setSelection({ key, index }),
          onClick: () => choose(row),
          style: { display: 'flex', alignItems: 'center', gap: 8, width: '100%', textAlign: 'left',
            font: 'inherit', color: 'inherit', background: index === activeIndex ? 'var(--dsw-alias-interactive-bg-hover)' : 'transparent',
            border: '1px solid var(--dsw-alias-border-l2)', borderRadius: 6, padding: '8px 10px', cursor: 'pointer' },
        }, h(HarnessMark, { harnessId: row.harnessId, size: 16 }),
          h('span', { style: { minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, row.label))),
        errorRevision === draftRev ? h('div', { role: 'status', style: { padding: '4px 6px', fontSize: 12, color: 'var(--dsw-alias-state-error-primary)' } }, t('unknown')) : null,
      );
    }
    const noopSubscribe = () => () => {};
    const noRestore = () => 0;
    const emptyConnectionState = Object.freeze({ status: 'idle', data: null, harnessId: null, error: null });
    const emptyConnectionSnapshot = () => emptyConnectionState;
    function UsageControl({ directory, t }) {
      const state = useDirectory(directory);
      const [open, setOpen] = React.useState(false);
      const trigger = React.useRef(null);
      const panel = React.useRef(null);
      const [position, setPosition] = React.useState({ width: 288, left: 12, bottom: 48, maxHeight: 320 });
      const harnessId = state.host?.session?.harnessId;
      const visible = state.status === 'ready' && typeof harnessId === 'string' && harnessId !== 'native';
      React.useEffect(() => { setOpen(false); }, [directory]);
      React.useEffect(() => {
        if (!open) return;
        panel.current?.focus();
        const place = () => {
          const rect = trigger.current?.getBoundingClientRect();
          if (!rect) return;
          const width = Math.min(320, Math.max(240, window.innerWidth - 24));
          setPosition({
            width,
            left: Math.max(12, Math.min(rect.right - width, window.innerWidth - width - 12)),
            bottom: Math.max(12, window.innerHeight - rect.top + 6),
            maxHeight: Math.max(120, Math.min(360, window.innerHeight - 24)),
          });
        };
        const outside = event => {
          if (!panel.current?.contains(event.target) && !trigger.current?.contains(event.target)) setOpen(false);
        };
        const keyboard = event => {
          if (event.key !== 'Escape') return;
          event.preventDefault();
          setOpen(false);
          trigger.current?.focus();
        };
        place();
        window.addEventListener('resize', place);
        window.addEventListener('scroll', place, true);
        document.addEventListener('pointerdown', outside);
        document.addEventListener('keydown', keyboard);
        return () => {
          window.removeEventListener('resize', place);
          window.removeEventListener('scroll', place, true);
          document.removeEventListener('pointerdown', outside);
          document.removeEventListener('keydown', keyboard);
        };
      }, [open]);
      if (!visible) return null;

      const formatCount = value => Number.isSafeInteger(value) ? value.toLocaleString() : '-';
      const formatCost = value => `$${value.toFixed(value >= 1 ? 2 : 3)}`;
      const formatLatency = value => value < 1000 ? `${Math.round(value)} ms` : `${(value / 1000).toFixed(1)} s`;
      const formatSpeed = value => `${value >= 100 ? Math.round(value) : value.toFixed(1)} tok/s`;
      const sections = [];
      const addRows = (key, title, rows) => {
        if (!rows.length) return;
        sections.push(h('div', { key: `${key}-heading`, style: {
          padding: '8px 0 3px', fontSize: 11, fontWeight: 600,
          color: 'var(--dsw-alias-label-secondary)',
        } }, title));
        rows.forEach((row, index) => sections.push(h('div', { key: `${key}-${index}`, style: {
          display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) auto', gap: 12, padding: '3px 0',
          fontSize: 12, alignItems: 'baseline',
        } },
        h('span', { style: { minWidth: 0, overflowWrap: 'anywhere', color: 'var(--dsw-alias-label-secondary)' } }, row.label),
        h('span', { style: { fontVariantNumeric: 'tabular-nums', textAlign: 'right', overflowWrap: 'anywhere' } }, row.value))));
      };
      const tokenRows = usage => {
        if (!usage) return [];
        const rows = [];
        if (usage.inputTokens !== undefined || usage.outputTokens !== undefined) {
          rows.push({ label: t('usageTokens'), value: `${formatCount(usage.inputTokens)} / ${formatCount(usage.outputTokens)}` });
        }
        if (usage.cachedInputTokens !== undefined) rows.push({ label: t('usageCacheRead'), value: formatCount(usage.cachedInputTokens) });
        if (usage.cacheWriteInputTokens !== undefined) rows.push({ label: t('usageCacheWrite'), value: formatCount(usage.cacheWriteInputTokens) });
        if (usage.totalTokens !== undefined) rows.push({ label: t('usageTotal'), value: formatCount(usage.totalTokens) });
        return rows;
      };
      const usage = state.usage;
      const sessionRows = tokenRows(usage?.session);
      if (usage?.session?.totalCostUsd !== undefined) {
        sessionRows.push({ label: t('usageNativeCost'), value: formatCost(usage.session.totalCostUsd) });
      }
      const latestRows = tokenRows(usage?.latest);
      if (usage?.latest?.contextUsedTokens !== undefined) {
        latestRows.push({ label: t('usageContext'),
          value: `${formatCount(usage.latest.contextUsedTokens)} / ${formatCount(usage.latest.contextWindowTokens)} (${(usage.latest.contextUsedTokens / usage.latest.contextWindowTokens * 100).toFixed(1)}%)` });
      }
      if (usage?.latest?.outputTokensPerSecond !== undefined) {
        latestRows.push({ label: t('usageOutputSpeed'), value: formatSpeed(usage.latest.outputTokensPerSecond) });
      }
      if (usage?.latest?.timeToFirstOutputMs !== undefined) {
        latestRows.push({ label: t('usageFirstOutput'), value: formatLatency(usage.latest.timeToFirstOutputMs) });
      }
      if (usage?.latest?.totalCostUsd !== undefined) {
        latestRows.push({ label: t('usageTurnNativeCost'), value: formatCost(usage.latest.totalCostUsd) });
      }
      if (usage) {
        addRows('session', t('usageSession'), sessionRows);
        addRows('latest', t('usageLatestTurn'), latestRows);
        const metadata = [{ label: t('usageObservedTurns'), value: formatCount(usage.turnsObserved) }];
        addRows('metadata', t('usage'), metadata);
        if (state.usageStatus === 'error') sections.push(h('div', { key: 'refresh-error', role: 'status', style: {
          paddingTop: 6, fontSize: 11, color: 'var(--dsw-alias-state-error-primary)', overflowWrap: 'anywhere',
        } }, t('usageReadFailed')));
        if (usage.truncated) sections.push(h('div', { key: 'truncated', role: 'note', style: {
          paddingTop: 6, fontSize: 11, color: 'var(--dsw-alias-label-secondary)', overflowWrap: 'anywhere',
        } }, t('usageHistoryLimited')));
        if (!latestRows.length) sections.push(h('div', { key: 'unknown', role: 'status', style: {
          padding: '4px 0', fontSize: 12, color: 'var(--dsw-alias-label-secondary)',
        } }, t('usageUnknown')));
      }
      const loading = state.usageStatus === 'loading' && !usage;
      const failed = state.usageStatus === 'error' && !usage;
      const close = () => { setOpen(false); trigger.current?.focus(); };
      const popover = open ? createPortal(h('div', {
        ref: panel, id: `${directory.id}-usage`, role: 'dialog', 'aria-label': t('usage'), tabIndex: -1,
        onKeyDown: event => { if (event.key === 'Escape') { event.preventDefault(); close(); } },
        style: { position: 'fixed', zIndex: 1000, ...position, boxSizing: 'border-box', overflow: 'auto',
          padding: '9px 11px', borderRadius: 6, border: '1px solid var(--dsw-alias-border-l2)',
          background: 'var(--dsw-alias-bg-base)', color: 'var(--dsw-alias-label-primary)',
          boxShadow: '0 8px 24px #0003', font: 'inherit' },
      },
      h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, fontSize: 13, fontWeight: 600 } },
        h('span', { style: { minWidth: 0, overflowWrap: 'anywhere' } }, t('usage')),
        h('button', { type: 'button', title: t('refresh'), 'aria-label': t('refresh'), style: iconButton,
          disabled: state.usageStatus === 'loading', onClick: () => directory.loadUsage(true).catch(() => {}) },
        h(IconRefreshOutlineRegular, { width: 15, height: 15, 'aria-hidden': true }))),
      loading ? h('div', { role: 'status', style: { padding: '9px 0', fontSize: 12 } }, t('usageLoading')) : null,
      failed ? h('div', { role: 'alert', style: { padding: '9px 0', fontSize: 12, color: 'var(--dsw-alias-state-error-primary)' } }, t('usageReadFailed')) : null,
      usage ? h('div', null, ...sections) : !loading && !failed ? h('div', {
        role: 'status', style: { padding: '9px 0', fontSize: 12, color: 'var(--dsw-alias-label-secondary)' },
      }, t('usageEmpty')) : null), document.body) : null;

      return h('div', { style: { display: 'inline-flex', alignItems: 'center' } },
        h('button', { ref: trigger, type: 'button', 'aria-label': t('usage'), title: t('usage'),
          'aria-haspopup': 'dialog', 'aria-expanded': open, 'aria-controls': `${directory.id}-usage`,
          style: { ...baseControl, display: 'inline-flex', alignItems: 'center', gap: 5, minHeight: 30, cursor: 'pointer' },
          onClick: () => {
            if (open) setOpen(false);
            else {
              setOpen(true);
              directory.loadUsage(true).catch(() => {});
            }
          },
        }, h(IconDataOutlineRegular, { width: 15, height: 15, 'aria-hidden': true }), t('usage')),
        popover);
    }
    function HarnessControl({ directory, binding, t, resolveText, useInput, inputActions, completeDraftRestore, compact = false,
      subscribeDraftRestore = noopSubscribe, getDraftRestoreVersion = noRestore }) {
      const input = typeof useInput === 'function' ? useInput(value => value) : null;
      const restoreVersion = React.useSyncExternalStore(subscribeDraftRestore, getDraftRestoreVersion, getDraftRestoreVersion);
      React.useEffect(() => {
        const restore = directory && completeDraftRestore ? completeDraftRestore(directory.id, binding, input, inputActions) : null;
        if (restore && typeof restore.then === 'function') restore.catch(error => directory?.setRestoreError(error));
      }, [directory, binding, input, inputActions, completeDraftRestore, restoreVersion]);
      const state = useDirectory(directory);
      const connectionStore = directory?.connections;
      const connectionState = React.useSyncExternalStore(
        connectionStore?.subscribe ?? noopSubscribe,
        connectionStore?.getSnapshot ?? emptyConnectionSnapshot,
        emptyConnectionSnapshot,
      );
      const [open, setOpen] = React.useState(false);
      const [moreOpen, setMoreOpen] = React.useState(false);
      const trigger = React.useRef(null);
      const panel = React.useRef(null);
      const focusIntent = React.useRef('selected');
      const [position, setPosition] = React.useState({ top: 0, left: 0, width: 260, maxHeight: 360 });
      const session = state.host?.session;
      const ready = state.status === 'ready';
      const busy = state.status === 'loading' || state.status === 'selecting';
      const currentHarness = state.host?.harnesses.find(item => item.id === session?.harnessId);
      const currentPreset = currentHarness?.presets?.find(item => item.id === session?.presetId);
      const currentLabel = currentPreset ? display(currentPreset.name, currentPreset.id, resolveText) : currentHarness ? display(currentHarness.name, currentHarness.id, resolveText) : t('chooseHarness');
      const close = (restoreFocus = true) => {
        setOpen(false);
        if (restoreFocus) trigger.current?.focus();
      };
      const menuItems = () => [...(panel.current?.querySelectorAll('[role="menuitemradio"], [role="menuitem"]') || [])]
        .filter(button => !button.disabled && !button.closest?.('[hidden]'));
      const focusMenuItem = position => {
        const items = menuItems();
        const selected = items.find(button => button.getAttribute('aria-checked') === 'true');
        const target = position === 'last' ? items.at(-1) : position === 'first' ? items[0] : selected || items[0];
        (target || panel.current)?.focus?.();
      };
      React.useEffect(() => { setOpen(false); }, [directory]);
      React.useEffect(() => {
        if (!open) return;
        const refresh = () => directory?.loadConnections(true).catch(() => {});
        window.addEventListener('focus', refresh);
        return () => window.removeEventListener('focus', refresh);
      }, [open, directory]);
      React.useEffect(() => {
        if (!open) return;
        focusMenuItem(focusIntent.current);
        focusIntent.current = 'selected';
        const place = () => {
          const rect = trigger.current?.getBoundingClientRect();
          if (!rect) return;
          const composer = trigger.current?.closest?.('[data-composer-card]')?.getBoundingClientRect();
          const upperEdge = composer?.top ?? rect.top;
          const width = Math.min(300, Math.max(230, window.innerWidth - 24));
          const below = window.innerHeight - rect.bottom - 12;
          const above = upperEdge - 12;
          setPosition({ width, maxHeight: Math.max(120, Math.min(360, Math.max(below, above))), left: Math.max(12, Math.min(rect.right - width, window.innerWidth - width - 12)),
            ...(above > below ? { bottom: window.innerHeight - upperEdge + 6 } : { top: rect.bottom + 6 }) });
        };
        const outside = event => { if (!panel.current?.contains(event.target) && !trigger.current?.contains(event.target)) close(false); };
        place();
        window.addEventListener('resize', place);
        window.addEventListener('scroll', place, true);
        document.addEventListener('pointerdown', outside);
        return () => { window.removeEventListener('resize', place); window.removeEventListener('scroll', place, true); document.removeEventListener('pointerdown', outside); };
      }, [open]);
      const navigateMenu = event => {
        if (event.key === 'Escape') {
          event.preventDefault();
          close();
          return;
        }
        if (event.key === 'Tab') {
          close(false);
          return;
        }
        if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
        const items = menuItems();
        if (!items.length) return;
        event.preventDefault();
        const current = event.target?.closest?.('button') || event.target;
        const index = items.indexOf(current);
        const target = event.key === 'Home' ? items[0]
          : event.key === 'End' ? items.at(-1)
            : event.key === 'ArrowDown' ? items[(index + 1 + items.length) % items.length]
              : items[(index - 1 + items.length) % items.length];
        target?.focus();
      };
      const openFromKeyboard = event => {
        if (!['ArrowDown', 'ArrowUp'].includes(event.key)) return;
        event.preventDefault();
        const position = event.key === 'ArrowUp' ? 'last' : 'first';
        if (open) focusMenuItem(position);
        else {
          focusIntent.current = position;
          directory?.loadConnections(true).catch(() => {});
          setOpen(true);
        }
      };
      const choose = (harnessId, presetId) => {
        close();
        directory?.startHarness(harnessId, presetId).catch(error => directory?.setRestoreError(error));
      };
      const runConnectionAction = (harness, action) => {
        if (action.mode === 'diagnostics') {
          openConnectionDiagnostics();
          return;
        }
        Promise.resolve(directory?.configureHarness(harness.id))
          .then(result => { if (result?.kind !== 'configured') openConnectionDiagnostics(); })
          .catch(() => openConnectionDiagnostics());
      };
      const displayItems = connectionDisplayItems(connectionState.data);
      const orderedHarnesses = state.host?.harnesses || [];
      const rank = id => id === 'native' ? -1 : displayItems.some(row => row.id === id) ? displayItems.findIndex(row => row.id === id) : displayItems.length;
      const options = orderedHarnesses.filter(harness => !harness.testOnly)
        .slice().sort((a, b) => rank(a.id) - rank(b.id))
        .flatMap(harness => (harness.presets?.length ? harness.presets : [{ id: '', name: harness.name }]).map(preset => ({ harness, preset })));
      const optionRows = options.map(({ harness, preset }) => {
        const unavailable = harness.available !== true || preset.available === false || !preset.id;
        const selected = session?.harnessId === harness.id && session?.presetId === preset.id;
        const action = connectionActionView(harness, connectionState);
        const actionLabel = action?.mode === 'install' ? t('installHarness')
          : action?.mode === 'configure' ? t('configureHarness')
            : action?.mode === 'busy' ? t('checkingConnection')
              : action?.mode === 'diagnostics' ? t('manageConnections') : '';
        const actionText = action?.mode === 'install' ? t('installShort')
          : action?.mode === 'configure' ? t('configureShort')
            : action?.mode === 'busy' ? t('checkingShort')
              : action?.mode === 'diagnostics' ? t('diagnosticsShort') : '';
        return h('div', { key: `${harness.id}:${preset.id}`, role: 'none', style: { display: 'flex', alignItems: 'center', gap: 4, width: '100%' } },
          h('button', { type: 'button', role: 'menuitemradio', 'aria-checked': selected, disabled: unavailable || busy,
            title: preset.reason || harness.reason || (selected ? t('fixed') : ''),
            onClick: () => choose(harness.id, preset.id),
            style: { display: 'flex', alignItems: 'center', gap: 9, flex: '1 1 auto', minWidth: 0, width: 0, minHeight: 38, padding: '7px 8px', border: 0, borderRadius: 6,
              color: unavailable ? 'var(--dsw-alias-label-tertiary)' : 'var(--dsw-alias-label-primary)', background: selected ? 'var(--dsw-alias-interactive-bg-hover)' : 'transparent', textAlign: 'left', cursor: unavailable ? 'not-allowed' : 'pointer' } },
            h(HarnessMark, { harnessId: harness.id, catalog: harness.catalog }),
            h('span', { style: { display: 'grid', minWidth: 0, gap: 1 } },
              h('strong', { style: { fontSize: 12, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, display(preset.name, preset.id || harness.id, resolveText)),
              h('span', { style: { fontSize: 11, color: 'var(--dsw-alias-label-secondary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, display(harness.name, harness.id, resolveText)))),
          action ? h('button', { type: 'button', role: 'menuitem', 'aria-label': `${actionLabel}: ${display(harness.name, harness.id, resolveText)}`,
            title: actionLabel, disabled: action.mode === 'busy',
            onClick: event => { event.stopPropagation(); runConnectionAction(harness, action); },
            style: { ...baseControl, flex: '0 0 auto', minHeight: 30, maxWidth: 96, padding: '4px 7px', fontSize: 11,
              color: action.mode === 'diagnostics' ? 'var(--dsw-alias-state-error-primary)' : 'var(--dsw-alias-label-primary)',
              cursor: action.mode === 'busy' ? 'wait' : 'pointer', whiteSpace: 'nowrap' } }, actionText) : null);
      });
      const isMore = index => displayItems.find(row => row.id === options[index].harness.id)?.section === 'more';
      const moreRows = optionRows.filter((_, index) => isMore(index));
      const popup = open ? h('div', { ref: panel, role: 'menu', 'aria-label': t('chooseHarness'), tabIndex: -1, onKeyDown: navigateMenu, style: { position: 'fixed', zIndex: 1000, ...position, boxSizing: 'border-box', overflow: 'auto', padding: 6, borderRadius: 8,
        border: '1px solid var(--dsw-alias-border-l2)', background: 'var(--dsw-alias-bg-base)', color: 'var(--dsw-alias-label-primary)', boxShadow: '0 8px 24px #0003' } },
        ...optionRows.filter((_, index) => !isMore(index)),
        moreRows.length ? h('button', { type: 'button', role: 'menuitem', 'aria-expanded': moreOpen, style: baseControl, onClick: () => setMoreOpen(value => !value) }, `${t('moreHarnesses')} (${moreRows.length})`) : null,
        h('div', { hidden: !moreOpen }, ...moreRows),
        h('button', { type: 'button', role: 'menuitem', style: baseControl, onClick: () => { close(); openConnectionDiagnostics(); } }, t('manageConnections'))) : null;
      return h('div', { style: { minWidth: 0, maxWidth: '100%' } },
        h('div', { style: { display: 'flex', alignItems: 'center', gap: 6, maxWidth: '100%' } },
          h('button', { ref: trigger, type: 'button', 'aria-label': compact ? t('newHarnessSession') : `${t('harness')}: ${currentLabel}`, 'aria-expanded': open, 'aria-haspopup': 'menu',
            disabled: !directory || !ready || busy, title: !directory ? t('unbound') : compact ? t('newHarnessSession') : t('chooseHarness'),
            style: compact ? { ...iconButton, width: 34, height: 34, background: 'var(--dsw-alias-bg-layer-2)' } : { ...baseControl, display: 'inline-flex', alignItems: 'center', gap: 7, maxWidth: 260, minWidth: 0, flex: '0 1 auto', cursor: 'pointer' },
            onKeyDown: openFromKeyboard,
            onClick: () => {
              if (!open) {
                focusIntent.current = 'selected';
                directory?.loadConnections(true).catch(() => {});
              }
              setOpen(value => !value);
            } }, h(HarnessMark, { harnessId: session?.harnessId || 'native', size: 16 }),
            compact ? h('span', { 'aria-hidden': true, style: { fontSize: 10, color: 'var(--dsw-alias-label-secondary)' } }, '⌄') : h('span', { style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, busy ? t('loading') : currentLabel)),
          compact ? null : h(Refresh, { directory, state, t })),
        popup ? createPortal(popup, document.body) : null,
        h(Status, { state, t }));
    }
    function HarnessLabel({ directory, t, resolveText }) {
      const state = useDirectory(directory);
      const session = state.host?.session;
      const harness = state.host?.harnesses.find(item => item.id === session?.harnessId);
      const preset = harness?.presets?.find(item => item.id === session?.presetId);
      if (!session) return null;
      return h('span', { title: session.reason || t('fixed'), style: { fontSize: 12, color: 'var(--dsw-alias-label-secondary)', maxWidth: 220, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } },
        [display(harness?.name, session.harnessId, resolveText), preset && display(preset.name, preset.id, resolveText)].filter(Boolean).join(' / '));
    }
    function SidebarHarnessIcon({ sessionId }) {
      const [state, setState] = React.useState({ status: 'loading', harnessId: null });
      React.useEffect(() => {
        let active = true;
        if (typeof sessionId !== 'string' || !sessionId) return () => { active = false; };
        const refresh = () => readSessionIdentity(sessionId).then(value => {
          if (active) setState({ status: 'ready', harnessId: value?.harnessId || null });
        }).catch(() => { if (active) setState({ status: 'error', harnessId: null }); });
        const unsubscribe = subscribeSessionIdentity(sessionId, refresh);
        refresh();
        return () => { active = false; unsubscribe(); };
      }, [sessionId]);
      if (state.status !== 'ready' || !state.harnessId || state.harnessId === 'native') return null;
      return h('span', { role: 'img', 'aria-label': `${state.harnessId} Harness`, title: `${state.harnessId} Harness`, style: { display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 18, height: 18, flex: 'none', pointerEvents: 'none' } },
        h(HarnessMark, { harnessId: state.harnessId, size: 15 }));
    }
    function ModelControl({ directory, owner, t, resolveText }) {
      const state = useDirectory(directory);
      const [open, setOpen] = React.useState(false);
      const [query, setQuery] = React.useState('');
      const [position, setPosition] = React.useState({ top: 0, left: 0, maxHeight: 420, width: 320 });
      const trigger = React.useRef(null);
      const panel = React.useRef(null);
      const search = React.useRef(null);
      const busy = state.status === 'loading' || state.status === 'selecting';
      const available = modelsAvailable(state);
      const currentRow = modelRows(state.groups).find(row => row.key === selectionKey(state.current));
      const currentLabel = state.status === 'ready' && !available ? t('modelsUnavailable') : currentRow ? display(currentRow.model.name, currentRow.model.id, resolveText) : state.current ? t('currentUnavailable') : t('chooseModel');
      const close = () => { setOpen(false); trigger.current?.focus(); };
      React.useEffect(() => { setOpen(false); setQuery(''); }, [directory]);
      React.useEffect(() => {
        if (!open) return;
        const place = () => {
          const rect = trigger.current?.getBoundingClientRect();
          if (!rect) return;
          const width = Math.max(0, Math.min(340, window.innerWidth - 24));
          const below = window.innerHeight - rect.bottom - 12;
          const above = rect.top - 12;
          const height = Math.max(40, Math.min(420, Math.max(below, above)));
          setPosition({ width, maxHeight: height, left: Math.max(12, Math.min(rect.right - width, window.innerWidth - width - 12)),
            ...(above > below ? { bottom: window.innerHeight - rect.top + 6 } : { top: rect.bottom + 6 }) });
        };
        const outside = event => { if (!panel.current?.contains(event.target) && !trigger.current?.contains(event.target)) setOpen(false); };
        place(); search.current?.focus();
        window.addEventListener('resize', place);
        window.addEventListener('scroll', place, true);
        document.addEventListener('pointerdown', outside);
        return () => { window.removeEventListener('resize', place); window.removeEventListener('scroll', place, true); document.removeEventListener('pointerdown', outside); };
      }, [open]);
      const choose = async key => { try { await directory.selectModel(modelSelection(state, key)); close(); } catch {} };
      const normalized = query.trim().toLocaleLowerCase();
      const rows = modelRows(state.groups).filter(row => display(row.model.name, row.model.id, resolveText).toLocaleLowerCase().includes(normalized));
      const navigate = event => {
        if (event.key === 'Escape') { event.preventDefault(); close(); return; }
        if (!['ArrowDown', 'ArrowUp'].includes(event.key)) return;
        const buttons = [...panel.current.querySelectorAll('[data-model-option]:not(:disabled)')];
        if (!buttons.length) return;
        event.preventDefault();
        const current = buttons.indexOf(document.activeElement);
        buttons[(current + (event.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length].focus();
      };
      const popup = open ? h('div', { ref: panel, role: 'dialog', 'aria-label': t('model'), onKeyDown: navigate,
        style: { position: 'fixed', zIndex: 1000, ...position, boxSizing: 'border-box', overflow: 'auto', padding: 10, borderRadius: 8,
          border: '1px solid var(--dsw-alias-border-l2)', background: 'var(--dsw-alias-bg-base)', color: 'var(--dsw-alias-label-primary)', boxShadow: '0 8px 24px #0002' } },
        h('div', { style: { display: 'flex', gap: 6, alignItems: 'center', marginBottom: 8 } },
          h('input', { ref: search, type: 'search', value: query, placeholder: t('search'), 'aria-label': t('search'),
            style: { ...baseControl, fontSize: 16, width: '100%', minWidth: 0 }, onChange: event => setQuery(event.target.value),
            onKeyDown: event => { const first = rows.find(row => row.model.available !== false); if (event.key === 'Enter' && first) { event.preventDefault(); if (!busy && available) choose(first.key); } },
          }), h(Refresh, { directory, state, t }),
          h('button', { type: 'button', style: iconButton, title: t('close'), 'aria-label': t('close'), onClick: close }, h(IconCloseOutlineRegular, { width: 16, height: 16, 'aria-hidden': true }))),
        busy ? h('div', { role: 'status', style: { fontSize: 12, padding: 6 } }, t('loading')) : null,
        ...state.groups.map(group => {
          const matches = rows.filter(row => row.group === group);
          return matches.length ? h('div', { key: group.id, role: 'group', 'aria-label': display(group.name, group.id, resolveText) },
            h('div', { style: { fontSize: 11, color: 'var(--dsw-alias-label-secondary)', padding: '8px 6px 3px' } }, display(group.name, group.id, resolveText)),
            ...matches.map(row => h('button', { key: row.key, type: 'button', 'data-model-option': true, 'aria-pressed': selectionKey(state.current) === row.key,
              disabled: busy || !available || state.status !== 'ready' || row.model.available === false, onClick: () => choose(row.key),
              style: { ...baseControl, display: 'flex', width: '100%', textAlign: 'left', border: 0, background: selectionKey(state.current) === row.key ? 'var(--dsw-alias-interactive-bg-hover)' : 'transparent', overflowWrap: 'anywhere' },
            }, display(row.model.name, row.model.id, resolveText)))) : null;
        }),
        !busy && !rows.length ? h('div', { role: 'status', style: { padding: 8, fontSize: 12 } }, normalized ? t('noMatch') : t('empty')) : null,
        currentRow?.model.reasoning?.efforts?.length ? h('label', { style: { display: 'flex', alignItems: 'center', gap: 8, paddingTop: 8, fontSize: 12 } }, t('effort'),
          h('select', { 'aria-label': t('effort'), value: state.current.reasoningEffort ?? currentRow.model.reasoning.defaultEffort ?? '', disabled: busy || !available || state.status !== 'ready',
            style: { ...baseControl, flex: 1, minWidth: 0 }, onChange: event => directory.selectModel({ ...state.current, reasoningEffort: event.target.value || undefined }).catch(() => {}),
          }, h('option', { value: '' }, t('defaultEffort')), ...currentRow.model.reasoning.efforts.map(effort => h('option', { key: effort.id, value: effort.id }, display(effort.name, effort.id, resolveText))))) : null,
        ...state.failures.map(failure => h('div', { key: failure.id, role: 'status', style: errorStyle }, `${display(failure.name, failure.id, resolveText)}: ${failure.message}`)),
        h(Status, { state, t })) : null;
      return h('div', { style: { minWidth: 0, maxWidth: '100%' } }, h('button', {
        ref: trigger, type: 'button', 'aria-label': `${t('model')}: ${currentLabel}`, 'aria-expanded': open, 'aria-haspopup': 'dialog',
        title: !directory ? t('unbound') : currentLabel, disabled: !directory || owner?.locked === true || directory.addressed || state.status === 'ready' && !available && state.host?.session.harnessId !== 'native',
        style: { ...baseControl, display: 'inline-flex', alignItems: 'center', gap: 5, maxWidth: 210, cursor: 'pointer' },
        onClick: () => { setQuery(''); setOpen(value => !value); directory.load().catch(() => {}); },
      }, h(IconDataOutlineRegular, { width: 16, height: 16, 'aria-hidden': true }),
        h('span', { style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, busy ? t('loading') : currentLabel)),
        popup ? createPortal(popup, document.body) : null,
        state.error && !open ? h(Status, { state, t }) : null);
    }
    function FastControl({ directory, owner, t }) {
      const state = useDirectory(directory);
      const currentRow = modelRows(state.groups).find(row => row.key === selectionKey(state.current));
      if (state.host?.session?.harnessId !== 'codex' || currentRow?.model.fastServiceTier !== 'priority') return null;
      const enabled = state.current?.serviceTier === 'priority';
      const disabled = owner?.locked === true || directory.addressed ||
        state.status !== 'ready' || !modelsAvailable(state);
      const label = enabled ? t('fastEnabled') : t('fastDisabled');
      return h('button', {
        type: 'button', 'aria-label': `${t('fast')}: ${label}`, 'aria-pressed': enabled,
        title: label, disabled,
        style: { ...iconButton, color: enabled ? 'var(--dsw-alias-label-primary)' : 'var(--dsw-alias-label-secondary)',
          background: enabled ? 'var(--dsw-alias-interactive-bg-hover)' : 'transparent',
          opacity: disabled ? 0.55 : 1 },
        onClick: () => directory.selectModel({ ...state.current, serviceTier: enabled ? null : 'priority' }).catch(() => {}),
      }, h(IconSparkleRegular, { width: 16, height: 16, 'aria-hidden': true }));
    }
    function ComposerControls(props) {
      return h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 6, minWidth: 0, maxWidth: '100%' } },
        h(ModelControl, props), h(FastControl, props), h(HarnessControl, { ...props, compact: true }), h(UsageControl, props));
    }

    const inject = ['commandUi', 'locale', 'sessions', 'slots', 'remote', 'remote.session', 'conversation', 'uiConversation', 'uiWorkspace'];
    function apply(ctx) {
      ctx.effect(() => ctx.locale.register(NS, dictionaries));
      const t = ctx.locale.bind(NS);
      const resolveText = value => ctx.locale.resolveText(value);
      const directories = createDirectories(ctx, createTransport(fetch));
      const requestFileChanges = createTransport(fetch);
      const fileChangeSources = new WeakMap();
      const fileChangeDirectories = new WeakMap();
      const activeFileChangeDirectories = new Set();
      const props = sessionId => {
        const binding = sessionId === undefined ? null : ctx.sessions.binding(sessionId);
        const directory = binding && ctx.sessions.scope(sessionId) ? directories.forSession(sessionId) : null;
        return { directory, binding, completeDraftRestore: directories.completeDraftRestore,
          subscribeDraftRestore: directories.subscribeDraftRestore, getDraftRestoreVersion: directories.getDraftRestoreVersion, t, resolveText };
      };
      ctx.effect(() => () => directories.dispose());
      ctx.effect(() => ctx.uiConversation.views.register({
        target: FILE_CHANGES_TARGET,
        create: () => ({
          empty: EMPTY_FILE_CHANGES_VIEW,
          replace: () => EMPTY_FILE_CHANGES_VIEW,
          apply: () => EMPTY_FILE_CHANGES_VIEW,
        }),
      }), 'local-harness-workbench: file changes target');
      ctx.effect(() => () => {
        for (const directory of activeFileChangeDirectories) directory.dispose();
        activeFileChangeDirectories.clear();
      });
      ctx.slots.inject('conversation.view', () => ctx.slots.register({
        name: 'conversation.view',
        id: FILE_CHANGES_TARGET,
        order: 45,
        locale: NS,
        label: () => t('fileChanges'),
        inject: sessionId => {
          const binding = ctx.sessions.binding(sessionId);
          if (!binding?.session) throw new Error(`local-harness-workbench: Session "${sessionId}" is unavailable`);
          const target = ctx.uiConversation.binding(sessionId).target(FILE_CHANGES_TARGET);
          let source = fileChangeSources.get(binding);
          if (!source) {
            source = {
              getSnapshot: () => target.getSnapshot() ?? EMPTY_FILE_CHANGES_VIEW,
              subscribe: listener => target.subscribe(listener),
            };
            fileChangeSources.set(binding, source);
          }
          let directory = fileChangeDirectories.get(binding);
          if (!directory) {
            directory = createFileChangesDirectory(sessionId, requestFileChanges);
            fileChangeDirectories.set(binding, directory);
            activeFileChangeDirectories.add(directory);
          }
          return {
            hooks: { fileChanges: source },
            directory,
            cancel: () => directory.stop(),
            t,
          };
        },
      }, FileChangesView));
      ctx.slots.inject('conversation.hero.agentPreset', () => ctx.slots.register({ name: 'conversation.hero.agentPreset', locale: NS, inject: props }, HarnessControl));
      ctx.slots.inject('conversation.session.header.actions', () => ctx.slots.register({ name: 'conversation.session.header.actions', id: 'harness-workbench', order: -10, locale: NS, inject: props }, HarnessLabel));
      ctx.slots.inject('sidebar.session.row.trailing', () => ctx.slots.register({ name: 'sidebar.session.row.trailing', id: 'harness-workbench-icon', order: -10, locale: NS }, SidebarHarnessIcon));
      ctx.slots.inject('conversation.input.model', () => ctx.slots.register({ name: 'conversation.input.model', locale: NS, inject: props }, ComposerControls));
      ctx.slots.inject('conversation.input.overlay', () => ctx.slots.register({ name: 'conversation.input.overlay', id: 'harness-delegation-mention', order: 5, locale: NS, inject: props }, DelegationMentionOverlay));
      ctx.effect(() => ctx.commandUi.register({
        name: 'model', label: () => t('modelCommand'), description: () => t('modelDescription'), icon: IconDataOutlineRegular,
        available: session => ctx.sessions.subagentAddress(session.sessionId) === undefined,
        ui: {
          kind: 'popupSelect', searchMode: 'fuzzy-label',
          searchLabels: () => ({ placeholder: t('search'), empty: t('empty'), noResults: t('noMatch') }),
          options: async session => {
            const state = await directories.forSession(session.sessionId).load(true);
            if (!modelsAvailable(state)) return [];
            return modelRows(state.groups).filter(row => row.model.available !== false).map(row => ({
              id: row.key, label: display(row.model.name, row.model.id, resolveText),
              group: { name: row.group.id, label: display(row.group.name, row.group.id, resolveText) }, active: row.key === selectionKey(state.current),
            }));
          },
          onSelect: async (option, session) => {
            const directory = directories.forSession(session.sessionId);
            await directory.selectModel(modelSelection(directory.getSnapshot(), option.id));
          },
        },
      }));
      ctx.on('connection/reset', () => {
        ctx.commandUi.dismiss('model');
        directories.refresh(true);
        const view = sharedConnections.getSnapshot();
        if (view.data || view.status === 'unknown') sharedConnections.load(true, undefined, Boolean(view.preferences)).catch(() => {});
      });
      for (const event of ['llm/adapters-updated', 'llm/models-updated', 'settings/document-updated', 'credentials/record-updated', 'credentials/reference-updated']) {
        ctx.remote.$on(event, () => directories.refresh());
      }
      ctx.effect(() => {
        const refresh = () => directories.refresh();
        window.addEventListener('focus', refresh);
        return () => window.removeEventListener('focus', refresh);
      });
    }
    return { apply, inject, WorkbenchDirectory, HarnessControl, HarnessMark, harnessDisplayName, hasHarnessMetadata, UsageControl, FastControl, FileChangesView,
      createDirectories, createTransport, createDraftRebinder, createConnectionActions, sharedConnections, validConnections, validPreferences, connectionDisplayItems, createFileChangesDirectory,
      connectionActionView, openConnectionDiagnostics, modelSelection, selectionKey, mentionTrigger, mentionTargets, DelegationMentionOverlay };
  },
});
