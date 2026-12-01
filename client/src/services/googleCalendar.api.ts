import api from './http-client';

export const googleCalendarAPI = {
  getAuthUrl: async () => {
    const res = await api.get('/google-calendar/auth-url');
    return res.data;
  },
  checkStatus: async () => {
    const res = await api.get('/google-calendar/status');
    return res.data;
  },
  disconnect: async () => {
    const res = await api.post('/google-calendar/disconnect');
    return res.data;
  },
  syncAnnouncement: async (announcementId: number | string, data: any = {}) => {
    const res = await api.post(`/google-calendar/sync/${announcementId}`, data);
    return res.data;
  },
  removeEvent: async (announcementId: number | string) => {
    const res = await api.delete(`/google-calendar/${announcementId}`);
    return res.data;
  }
};
