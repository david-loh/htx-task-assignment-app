import type { ThemeConfig } from 'antd';

export const themeConfig: ThemeConfig = {
  token: {
    fontFamily: '"Avenir Next", "Segoe UI", sans-serif',
    fontSize: 15,
    colorPrimary: '#006e66',
    colorText: '#172e36',
    colorTextSecondary: '#50636b',
    colorBgLayout: '#f5f8f8',
  },
  components: {
    Layout: { headerBg: '#fff', headerPadding: 0 },
  },
};
