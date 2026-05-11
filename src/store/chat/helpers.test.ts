import {
  type LobeAgentChatConfig,
  type OpenAIChatMessage,
  type UIChatMessage,
} from '@lobechat/types';
import { describe, expect, it, vi } from 'vitest';

import * as tokenizerObj from '@/utils/tokenizer';

import { chatHelpers } from './helpers';

// Mock encodeAsync function
vi.mock('@/utils/tokenizer', () => ({
  encodeAsync: vi.fn((text) => Promise.resolve(text.length)),
}));

describe('chatHelpers', () => {
  describe('getMessagesTokenCount', () => {
    it('returns token count for a list of messages', async () => {
      const messages = [{ content: 'Hello' }, { content: 'World' }] as OpenAIChatMessage[];
      const tokenCount = await chatHelpers.getMessagesTokenCount(messages);
      expect(tokenCount).toBe('HelloWorld'.length);
    });

    it('returns 0 for an empty array', async () => {
      const tokenCount = await chatHelpers.getMessagesTokenCount([]);
      expect(tokenCount).toBe(0);
    });

    it('handles messages with empty content', async () => {
      const messages = [
        { content: 'Hello' },
        { content: '' },
        { content: 'World' },
      ] as OpenAIChatMessage[];
      const tokenCount = await chatHelpers.getMessagesTokenCount(messages);
      expect(tokenCount).toBe('HelloWorld'.length);
    });

    it('throws an error when encodeAsync fails', async () => {
      vi.spyOn(tokenizerObj, 'encodeAsync').mockRejectedValue(new Error('Test error'));
      await expect(
        chatHelpers.getMessagesTokenCount([{ content: 'Hello' }] as OpenAIChatMessage[]),
      ).rejects.toThrow('Test error');
    });
  });

  describe('getMessageById', () => {
    const messages = [
      { id: '1', content: 'Hello' },
      { id: '2', content: 'World' },
    ] as UIChatMessage[];

    it('finds a message by id', () => {
      const message = chatHelpers.getMessageById(messages, '1');
      expect(message).toEqual({ id: '1', content: 'Hello' });
    });

    it('returns undefined for an invalid id', () => {
      const message = chatHelpers.getMessageById(messages, '3');
      expect(message).toBeUndefined();
    });

    it('returns undefined for an empty array', () => {
      const message = chatHelpers.getMessageById([], '1');
      expect(message).toBeUndefined();
    });
  });

  describe('getSlicedMessages', () => {
    const messages = [
      { id: '1', content: 'First' },
      { id: '2', content: 'Second' },
      { id: '3', content: 'Third' },
    ] as UIChatMessage[];

    it('returns all messages if history is disabled', () => {
      const config = { enableHistoryCount: false, historyCount: undefined } as LobeAgentChatConfig;
      const slicedMessages = chatHelpers.getSlicedMessages(messages, config);
      expect(slicedMessages).toEqual(messages);
    });

    it('returns last N messages based on historyCount', () => {
      const config = { enableHistoryCount: true, historyCount: 2 } as LobeAgentChatConfig;
      const slicedMessages = chatHelpers.getSlicedMessages(messages, config);
      expect(slicedMessages).toEqual([
        { id: '2', content: 'Second' },
        { id: '3', content: 'Third' },
      ]);
    });

    it('returns empty array when historyCount is negative', () => {
      const config = { enableHistoryCount: true, historyCount: -1 } as LobeAgentChatConfig;
      const slicedMessages = chatHelpers.getSlicedMessages(messages, config);
      expect(slicedMessages).toEqual([]);
    });

    it('returns all messages if historyCount exceeds the array length', () => {
      const config = { enableHistoryCount: true, historyCount: 5 } as LobeAgentChatConfig;
      const slicedMessages = chatHelpers.getSlicedMessages(messages, config);
      expect(slicedMessages).toEqual(messages);
    });

    it('returns an empty array for an empty message array', () => {
      const config = { enableHistoryCount: true, historyCount: 2 } as LobeAgentChatConfig;
      const slicedMessages = chatHelpers.getSlicedMessages([], config);
      expect(slicedMessages).toEqual([]);
    });

    it('returns an empty array when historyCount is zero', () => {
      const config = { enableHistoryCount: true, historyCount: 0 } as LobeAgentChatConfig;
      const slicedMessages = chatHelpers.getSlicedMessages(messages, config);
      expect(slicedMessages).toEqual([]);
    });
  });

  describe('extractMessageContent', () => {
    describe('standard messages', () => {
      it('extracts content from user message', () => {
        const message = { role: 'user', content: 'Hello' } as UIChatMessage;
        expect(chatHelpers.extractMessageContent(message)).toBe('Hello');
      });

      it('extracts content from assistant message with reasoning', () => {
        const message = {
          role: 'assistant',
          content: 'Response',
          reasoning: { content: 'Thinking...' },
        } as UIChatMessage;
        expect(chatHelpers.extractMessageContent(message)).toBe('ResponseThinking...');
      });

      it('includes RAG query content', () => {
        const message = {
          role: 'user',
          content: 'Question',
          ragQuery: 'search query',
          ragRawQuery: 'raw search query',
        } as UIChatMessage;
        expect(chatHelpers.extractMessageContent(message)).toBe(
          'Questionsearch queryraw search query',
        );
      });

      it('includes search/grounding content', () => {
        const message = {
          role: 'assistant',
          content: 'Response',
          search: {
            searchQueries: ['query1', 'query2'],
            citations: [{ title: 'Source A' }, { title: 'Source B' }],
          },
        } as UIChatMessage;
        expect(chatHelpers.extractMessageContent(message)).toBe(
          'Responsequery1query2Source ASource B',
        );
      });

      it('returns empty string for message without content', () => {
        const message = { role: 'user' } as UIChatMessage;
        expect(chatHelpers.extractMessageContent(message)).toBe('');
      });
    });

    describe('assistantGroup', () => {
      it('extracts content from children array', () => {
        const message = {
          role: 'assistantGroup',
          content: '',
          children: [
            { id: '1', content: 'First response' },
            { id: '2', content: 'Second response' },
          ],
        } as UIChatMessage;
        expect(chatHelpers.extractMessageContent(message)).toBe('First responseSecond response');
      });

      it('includes tool results from children', () => {
        const message = {
          role: 'assistantGroup',
          content: '',
          children: [
            {
              id: '1',
              content: 'Response',
              tools: [
                {
                  arguments: '{"city":"San Francisco"}',
                  result: { content: 'Tool result' },
                },
              ],
            },
          ],
        } as UIChatMessage;
        expect(chatHelpers.extractMessageContent(message)).toBe(
          'Response{"city":"San Francisco"}Tool result',
        );
      });

      it('includes reasoning content from children', () => {
        const message = {
          role: 'assistantGroup',
          content: '',
          children: [
            {
              id: '1',
              content: 'Response',
              reasoning: { content: 'Thought process' },
            },
          ],
        } as UIChatMessage;
        expect(chatHelpers.extractMessageContent(message)).toBe('ResponseThought process');
      });
    });

    describe('supervisor', () => {
      it('extracts content from children array', () => {
        const message = {
          role: 'supervisor',
          content: '',
          children: [{ id: '1', content: 'Supervisor response' }],
        } as UIChatMessage;
        expect(chatHelpers.extractMessageContent(message)).toBe('Supervisor response');
      });
    });

    describe('tasks', () => {
      it('extracts content from tasks array recursively', () => {
        const message = {
          role: 'tasks',
          content: '',
          tasks: [
            { id: '1', role: 'task', content: 'Task 1 result' },
            { id: '2', role: 'task', content: 'Task 2 result' },
          ],
        } as UIChatMessage;
        expect(chatHelpers.extractMessageContent(message)).toBe('Task 1 resultTask 2 result');
      });
    });

    describe('agentCouncil', () => {
      it('extracts content from members array recursively', () => {
        const message = {
          role: 'agentCouncil',
          content: '',
          members: [
            { id: '1', role: 'assistant', content: 'Agent A says' },
            { id: '2', role: 'assistant', content: 'Agent B says' },
          ],
        } as UIChatMessage;
        expect(chatHelpers.extractMessageContent(message)).toBe('Agent A saysAgent B says');
      });

      it('handles nested assistantGroup in members', () => {
        const message = {
          role: 'agentCouncil',
          content: '',
          members: [
            {
              id: '1',
              role: 'assistantGroup',
              content: '',
              children: [{ id: '2', content: 'Nested content' }],
            },
          ],
        } as UIChatMessage;
        expect(chatHelpers.extractMessageContent(message)).toBe('Nested content');
      });
    });

    describe('compare', () => {
      it('extracts content from columns array', () => {
        const message = {
          id: '1',
          role: 'compare',
          content: '',
          createdAt: Date.now(),
          updatedAt: Date.now(),
          columns: [
            [{ id: '2', role: 'assistant', content: 'Column A' }],
            [{ id: '3', role: 'assistant', content: 'Column B' }],
          ],
        } as UIChatMessage;
        expect(chatHelpers.extractMessageContent(message)).toBe('Column AColumn B');
      });

      it('handles compareGroup role for compatibility', () => {
        const message = {
          id: '1',
          role: 'compareGroup',
          content: '',
          createdAt: Date.now(),
          updatedAt: Date.now(),
          columns: [
            [{ id: '2', role: 'assistant', content: 'Response A' }],
            [{ id: '3', role: 'assistant', content: 'Response B' }],
          ],
        } as UIChatMessage;
        expect(chatHelpers.extractMessageContent(message)).toBe('Response AResponse B');
      });
    });

    describe('compressedGroup', () => {
      it('extracts summary from content', () => {
        const message = {
          role: 'compressedGroup',
          content: 'Summary of conversation',
        } as UIChatMessage;
        expect(chatHelpers.extractMessageContent(message)).toBe('Summary of conversation');
      });

      it('ignores compressedMessages (UI metadata not sent to model)', () => {
        const message = {
          role: 'compressedGroup',
          content: 'Summary: ',
          compressedMessages: [
            { id: '1', role: 'user', content: 'Question' },
            { id: '2', role: 'assistant', content: 'Answer' },
          ],
        } as UIChatMessage;
        // Only content is counted; compressedMessages are UI snapshot metadata
        expect(chatHelpers.extractMessageContent(message)).toBe('Summary: ');
      });

      it('ignores pinnedMessages (UI metadata not sent to model)', () => {
        const message = {
          role: 'compressedGroup',
          content: 'Summary',
          pinnedMessages: [
            { id: '1', role: 'assistant', content: 'Important message' },
            { id: '2', role: 'user', content: 'Follow-up' },
          ],
        } as UIChatMessage;
        // Only content is counted; pinnedMessages are UI snapshot metadata
        expect(chatHelpers.extractMessageContent(message)).toBe('Summary');
      });
    });
  });
});
