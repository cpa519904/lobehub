import { type OpenAIChatMessage, type UIChatMessage } from '@lobechat/types';

import { encodeAsync } from '@/utils/tokenizer';

export const getMessagesTokenCount = async (messages: OpenAIChatMessage[]) =>
  encodeAsync(messages.map((m) => m.content).join(''));

export const getMessageById = (
  messages: UIChatMessage[],
  id: string,
): UIChatMessage | undefined => {
  // First try to find in top-level messages
  const directMatch = messages.find((m) => m.id === id);
  if (directMatch) return directMatch;

  // If not found, search in agentCouncil members
  for (const message of messages) {
    if (message.role === 'agentCouncil' && (message as any).members) {
      const member = (message as any).members.find((m: UIChatMessage) => m.id === id);
      if (member) return member;
    }
  }

  return undefined;
};

const getSlicedMessages = (
  messages: UIChatMessage[],
  options: {
    enableHistoryCount?: boolean;
    historyCount?: number;
    includeNewUserMessage?: boolean;
  },
): UIChatMessage[] => {
  // if historyCount is not enabled, return all messages
  if (!options.enableHistoryCount || options.historyCount === undefined) return messages;

  // if user send message, history will include this message so the total length should +1
  const messagesCount = !!options.includeNewUserMessage
    ? options.historyCount + 1
    : options.historyCount;

  // if historyCount is negative or set to 0, return empty array
  if (messagesCount <= 0) return [];

  // if historyCount is positive, return last N messages
  return messages.slice(-messagesCount);
};

/**
 * Extract content string from a UIChatMessage, handling virtual message types
 * Recursively processes nested structures (children, tasks, members, columns)
 */
export const extractMessageContent = (message: UIChatMessage): string => {
  const role = message.role;

  // Standard messages: use content directly
  if (
    role === 'user' ||
    role === 'assistant' ||
    role === 'system' ||
    role === 'tool' ||
    role === 'task'
  ) {
    let content = message.content || '';
    // Include reasoning content for accurate token estimation
    if (message.reasoning?.content) {
      content += message.reasoning.content;
    }
    // Include RAG query content
    if (message.ragQuery) {
      content += message.ragQuery;
    }
    if (message.ragRawQuery) {
      content += message.ragRawQuery;
    }
    // Include search/grounding content
    if (message.search) {
      if (message.search.searchQueries?.length) {
        content += message.search.searchQueries.join('');
      }
      if (message.search.citations?.length) {
        content += message.search.citations.map((c) => c.title || '').join('');
      }
    }
    return content;
  }

  // assistantGroup / supervisor: extract from children array
  if (role === 'assistantGroup' || role === 'supervisor') {
    if (message.children?.length) {
      return message.children
        .map((block) => {
          let blockContent = block.content || '';
          // Include reasoning content
          if (block.reasoning?.content) {
            blockContent += block.reasoning.content;
          }
          // Include tool calls and results (part of conversation context)
          if (block.tools?.length) {
            block.tools.forEach((tool) => {
              // Tool call arguments (model generated JSON)
              if (tool.arguments) {
                blockContent += tool.arguments;
              }
              // Tool result content
              if (tool.result?.content) {
                blockContent += tool.result.content;
              }
            });
          }
          return blockContent;
        })
        .join('');
    }
    return message.content || '';
  }

  // tasks / groupTasks: extract from tasks array (recursive)
  if (role === 'tasks' || role === 'groupTasks') {
    if (message.tasks?.length) {
      return message.tasks.map(extractMessageContent).join('');
    }
    return '';
  }

  // agentCouncil: extract from members array (recursive)
  if (role === 'agentCouncil') {
    if (message.members?.length) {
      return message.members.map(extractMessageContent).join('');
    }
    return '';
  }

  // compare / compareGroup: extract from columns array (recursive)
  // Note: FlatListBuilder outputs 'compare', but type defines 'compareGroup'
  if (role === 'compare' || role === 'compareGroup') {
    const columns = (message as any).columns as UIChatMessage[][] | undefined;
    if (columns?.length) {
      return columns.flat().map(extractMessageContent).join('');
    }
    return '';
  }

  // compressedGroup: content (summary) + compressedMessages + pinnedMessages
  if (role === 'compressedGroup') {
    let content = message.content || '';
    // Include compressedMessages (recursive)
    if (message.compressedMessages?.length) {
      content += message.compressedMessages.map(extractMessageContent).join('');
    }
    // Include pinnedMessages content
    if (message.pinnedMessages?.length) {
      content += message.pinnedMessages.map((p) => p.content || '').join('');
    }
    return content;
  }

  // Fallback for unknown types
  return message.content || '';
};

export const chatHelpers = {
  extractMessageContent,
  getMessageById,
  getMessagesTokenCount,
  getSlicedMessages,
};
