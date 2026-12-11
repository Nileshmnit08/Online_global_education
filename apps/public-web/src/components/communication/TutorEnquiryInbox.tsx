'use client';

import React, { useEffect, useState } from 'react';

interface EnquirySummary {
  id: string;
  enquiryCategory: string;
  enquiryStatus: string;
  initialMessage: string;
  lastMessageAt: string;
}

interface MessageItem {
  id: string;
  senderUserId: string;
  messageText: string;
  sentAt: string;
}

interface TutorEnquiryInboxProps {
  apiBaseUrl: string;
  accessToken: string;
  roleMode: 'STUDENT' | 'TUTOR';
}

export function TutorEnquiryInbox({ apiBaseUrl, accessToken, roleMode }: TutorEnquiryInboxProps) {
  const [enquiries, setEnquiries] = useState<EnquirySummary[]>([]);
  const [selectedId, setSelectedId] = useState<string>('');
  const [messages, setMessages] = useState<MessageItem[]>([]);
  const [replyText, setReplyText] = useState('');

  const basePath =
    roleMode === 'TUTOR' ? '/api/v1/tutors/me/enquiries' : '/api/v1/students/me/tutor-enquiries';

  const authHeaders = {
    Authorization: `Bearer ${accessToken}`,
    'Content-Type': 'application/json',
  };

  async function loadEnquiries() {
    const res = await fetch(`${apiBaseUrl}${basePath}`, { headers: authHeaders });
    if (res.ok) {
      const json = await res.json();
      const list: EnquirySummary[] = json.data?.enquiries ?? [];
      setEnquiries(list);
      if (!selectedId && list[0]) setSelectedId(list[0].id);
    }
  }

  async function loadMessages(enquiryId: string) {
    const res = await fetch(`${apiBaseUrl}${basePath}/${enquiryId}/messages`, {
      headers: authHeaders,
    });
    if (res.ok) {
      const json = await res.json();
      setMessages(json.data?.messages ?? []);
    }
  }

  useEffect(() => {
    void loadEnquiries();
  }, []);

  useEffect(() => {
    if (selectedId) void loadMessages(selectedId);
  }, [selectedId]);

  async function handleSend(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedId || !replyText.trim()) return;
    await fetch(`${apiBaseUrl}${basePath}/${selectedId}/messages`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ messageText: replyText.trim() }),
    });
    setReplyText('');
    await loadMessages(selectedId);
  }

  return (
    <div className="mx-auto grid max-w-6xl gap-4 p-4 md:grid-cols-3 md:p-6">
      <aside className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <h2 className="text-lg font-semibold text-slate-900">
          {roleMode === 'TUTOR' ? 'Tutor Enquiry Inbox' : 'My Tutor Enquiries'}
        </h2>
        <ul className="mt-3 space-y-2">
          {enquiries.map((enq) => (
            <li key={enq.id}>
              <button
                type="button"
                onClick={() => setSelectedId(enq.id)}
                className={`w-full rounded-lg border p-3 text-left text-sm ${
                  selectedId === enq.id ? 'border-indigo-600 bg-indigo-50' : 'border-slate-200'
                }`}
              >
                <div className="font-medium text-slate-900">{enq.enquiryCategory}</div>
                <div className="truncate text-xs text-slate-500">{enq.initialMessage}</div>
                <div className="mt-1 text-xs font-medium text-indigo-700">{enq.enquiryStatus}</div>
              </button>
            </li>
          ))}
        </ul>
      </aside>

      <section className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-sm md:col-span-2">
        <div className="space-y-3">
          <h3 className="text-base font-semibold text-slate-900">Conversation</h3>
          {messages.map((m) => (
            <div key={m.id} className="rounded-lg bg-slate-50 p-3 text-sm">
              <p className="text-slate-800">{m.messageText}</p>
              <span className="text-xs text-slate-400">{m.sentAt}</span>
            </div>
          ))}
        </div>
        <form onSubmit={handleSend} className="mt-4 flex gap-2 border-t border-slate-100 pt-3">
          <input
            type="text"
            value={replyText}
            onChange={(e) => setReplyText(e.target.value)}
            placeholder="Write a message..."
            className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <button
            type="submit"
            className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white"
          >
            Send
          </button>
        </form>
      </section>
    </div>
  );
}
