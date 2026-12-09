import { useCallback, useReducer } from 'react';
import { updateSettings } from '@/services/cmds';

enum Actions {
  UpdateSetting = 'UPDATE_SETTING',
  ReplaceSettings = 'REPLACE_SETTINGS',
}

type DispatchAction = {
  type: Actions;
  payload: Partial<Nvmd.Setting>;
};

function settingsReducer(
  state: Nvmd.Setting,
  action: DispatchAction,
): Nvmd.Setting {
  switch (action.type) {
    case Actions.UpdateSetting: {
      return {
        ...state,
        ...action.payload,
      };
    }
    // MCP 从另一个进程改了盘：整份换掉，别和旧字段混在一起
    case Actions.ReplaceSettings: {
      return { ...state, ...action.payload };
    }
    default: {
      return { ...state };
    }
  }
}

export function useSettings(defaultSettings: Nvmd.Setting) {
  const [settings, dispatch] = useReducer(settingsReducer, {
    ...defaultSettings,
  });

  // update setting
  const updateSetting = async (setting: Nvmd.Setting) => {
    await updateSettings(setting);
    dispatch({
      type: Actions.UpdateSetting,
      payload: { ...setting },
    });
  };

  // replace settings read back from disk
  const replaceSettings = useCallback((setting: Nvmd.Setting) => {
    dispatch({
      type: Actions.ReplaceSettings,
      payload: { ...setting },
    });
  }, []);

  return {
    settings,
    updateSetting,
    replaceSettings,
  };
}
