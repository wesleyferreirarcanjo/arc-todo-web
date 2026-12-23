import { userMessage as formatUserError, WEB_ERROR } from '../lib/errors/messages';
import { useCallback, useEffect, useRef, useState, type Ref } from 'react';
import { AnimatePresence, LayoutGroup, motion } from 'framer-motion';
import { streamChatMessage } from '../lib/api/chat';
import type { ChatMessage } from '../lib/api/chat';
import { useChat } from '../context/ChatContext';
import { useWorkspace } from '../context/WorkspaceContext';
import { useMotionTransition } from '../lib/motion/useMotionTransition';
import {
  formatConversationDisplayTitle,
  formatTaskChipLabel,
  messageHasTaskRefTokens,
  splitMessageWithTaskRefs,
} from '../lib/chat/taskRefTokens';
import {
  chatMessageVariants,
  chatPanelSpringTransition,
  chatPanelVariants,
} from '../lib/motion/variants';
import { SHELL_MOBILE_QUERY, useMediaQuery } from '../hooks/useMediaQuery';
import { ChatComposer, type ChatComposerHandle } from './ChatComposer';
import {
  Button,
  ChatMessage as ChatBubble,
  EmptyState,
  Icon,
  IconButton,
  MenuRow,
  Notice,
  Popover,
  Pressable,
  Tabs,
} from 'arc-frontend/react';
import { IosHapticHit } from './IosHapticHit';

function AssistantIcon() {
  return (
    <svg
      className="chat-widget-fab-icon"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 3c-4.4 0-8 2.9-8 6.5 0 2.1 1.2 4 3.1 5.2L6.5 19l3.4-1.8c.7.1 1.4.2 2.1.2 4.4 0 8-2.9 8-6.5S16.4 3 12 3z" />
      <circle cx="9" cy="9.5" r="0.85" fill="currentColor" stroke="none" />
      <circle cx="12" cy="9.5" r="0.85" fill="currentColor" stroke="none" />
      <circle cx="15" cy="9.5" r="0.85" fill="currentColor" stroke="none" />
    </svg>
  );
}

const MotionPressable = motion.create(Pressable);
const TAB_ID_BASE = 'chat-conversation';

function TypingIndicator() {
  return (
    <div className="chat-widget-typing" aria-label="Assistant is typing">
      <span />
      <span />
      <span />
    </div>
  );
}

interface ChatLauncherButtonProps {
  chatOpen: boolean;
  iconOpen: boolean;
  panelId: string;
  fabIconTransition: ReturnType<typeof useMotionTransition>['fast'] | object;
  onToggle: () => void;
  buttonRef?: Ref<HTMLButtonElement>;
}

function ChatLauncherButton({
  chatOpen,
  iconOpen,
  panelId,
  fabIconTransition,
  onToggle,
  buttonRef,
}: ChatLauncherButtonProps) {
  return (
    <MotionPressable
      ref={buttonRef}
      layout
      layoutId="chat-widget-launcher"
      className={`chat-widget-fab${chatOpen ? ' is-open' : ' is-closed'} ios-haptic-host`}
      aria-label={chatOpen ? 'Close assistant' : 'Open assistant'}
      aria-expanded={chatOpen}
      aria-controls={panelId}
      onClick={onToggle}
      initial={false}
      whileHover={{ scale: 1.06 }}
      whileTap={{ scale: 0.94 }}
      transition={{
        ...chatPanelSpringTransition,
        layout: chatPanelSpringTransition,
      }}
    >
      <AnimatePresence mode="wait" initial={false}>
        {iconOpen ? (
          <motion.span
            key="close"
            className="chat-widget-fab-content"
            initial={{ opacity: 0, rotate: -120, scale: 0.65 }}
            animate={{ opacity: 1, rotate: 0, scale: 1 }}
            exit={{ opacity: 0, rotate: 120, scale: 0.65 }}
            transition={fabIconTransition}
          >
            <Icon name="close" className="chat-widget-close-icon" />
          </motion.span>
        ) : (
          <motion.span
            key="open"
            className="chat-widget-fab-content"
            initial={{ opacity: 0, rotate: 120, scale: 0.65 }}
            animate={{ opacity: 1, rotate: 0, scale: 1 }}
            exit={{ opacity: 0, rotate: -120, scale: 0.65 }}
            transition={fabIconTransition}
          >
            <AssistantIcon />
          </motion.span>
        )}
      </AnimatePresence>
      <IosHapticHit />
    </MotionPressable>
  );
}

function isLocalWelcomeMessage(message: ChatMessage) {
  return (
    message.role === 'assistant' &&
    message.content.startsWith('Hi! I can help you manage Arc Todo tasks.')
  );
}

function MessageBody({ content }: { content: string }) {
  const parts = splitMessageWithTaskRefs(content);

  if (parts.length === 0 && messageHasTaskRefTokens(content)) {
    return (
      <p>
        <span className="chat-message-ref">Task reference</span>
      </p>
    );
  }

  return (
    <p>
      {parts.map((part, index) =>
        part.type === 'text' ? (
          part.value ? <span key={`text-${index}`}>{part.value}</span> : null
        ) : (
          <span
            key={`ref-${part.ref.taskId}-${index}`}
            className="chat-message-ref"
            title={`${part.ref.title} (${part.ref.taskId})`}
          >
            {formatTaskChipLabel(part.ref.title, part.ref.taskId)}
          </span>
        ),
      )}
    </p>
  );
}

export function ChatWidget() {
  const { currentOrgId, currentProjectId } = useWorkspace();
  const isMobileShell = useMediaQuery(SHELL_MOBILE_QUERY);
  const {
    chatOpen,
    setChatOpen,
    conversations,
    visibleConversations,
    overflowConversations,
    activeConversationId,
    messages,
    loadingConversations,
    loadingMessages,
    pendingTaskInsert,
    clearPendingTaskInsert,
    createNewConversation,
    selectConversation,
    selectOverflowConversation,
    removeConversation,
    registerComposer,
    ensureActiveConversation,
    refreshConversations,
    appendLocalMessage,
    updateLastAssistantMessage,
  } = useChat();
  const { base, fast, reducedMotion } = useMotionTransition();

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [closingConversationId, setClosingConversationId] = useState<string | null>(
    null,
  );
  const [overflowOpen, setOverflowOpen] = useState(false);
  const [launcherIconOpen, setLauncherIconOpen] = useState(chatOpen);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const composerRef = useRef<ChatComposerHandle>(null);
  const overflowTriggerRef = useRef<HTMLButtonElement>(null);
  const launcherRef = useRef<HTMLButtonElement>(null);
  const wasOpenRef = useRef(chatOpen);
  const panelId = 'chat-widget-panel';

  const scrollToBottom = useCallback(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, []);

  useEffect(() => {
    registerComposer({
      insertRef: (ref) => composerRef.current?.insertRef(ref),
      removeRef: (taskId) => composerRef.current?.removeRef(taskId),
      containsRef: (taskId) => composerRef.current?.containsRef(taskId) ?? false,
      getContent: () =>
        composerRef.current?.getContent() ?? { text: '', taskRefs: [] },
    });
    return () => registerComposer(null);
  }, [registerComposer]);

  useEffect(() => {
    if (pendingTaskInsert && composerRef.current) {
      composerRef.current.insertRef(pendingTaskInsert);
      clearPendingTaskInsert();
      composerRef.current.focus();
    }
  }, [clearPendingTaskInsert, pendingTaskInsert]);

  useEffect(() => {
    composerRef.current?.clear();
  }, [activeConversationId]);

  useEffect(() => {
    if (chatOpen) {
      scrollToBottom();
    }
  }, [messages, loading, chatOpen, scrollToBottom]);

  useEffect(() => {
    if (!chatOpen) {
      return;
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setChatOpen(false);
      }
    }

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [chatOpen, setChatOpen]);

  useEffect(() => {
    // Moving between conversations with the arrow keys must keep the focus on the tabs.
    const onTabsByKeyboard = document.activeElement?.matches(
      '.chat-widget-tab-list [role="tab"]:focus-visible',
    );
    if (chatOpen && !onTabsByKeyboard) {
      composerRef.current?.focus();
    }
  }, [chatOpen, activeConversationId]);

  useEffect(() => {
    if (!chatOpen || !activeConversationId) return;
    document
      .getElementById(`${TAB_ID_BASE}-${activeConversationId}`)
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [chatOpen, activeConversationId, visibleConversations]);

  // Return focus to the launcher after the panel closes (Escape or close button).
  useEffect(() => {
    if (wasOpenRef.current && !chatOpen) {
      launcherRef.current?.focus();
    }
    wasOpenRef.current = chatOpen;
  }, [chatOpen]);

  useEffect(() => {
    const delayMs = reducedMotion ? 0 : 320;
    const timeoutId = window.setTimeout(() => {
      setLauncherIconOpen(chatOpen);
    }, delayMs);

    return () => window.clearTimeout(timeoutId);
  }, [chatOpen, reducedMotion]);

  async function handleSubmit() {
    const { text, taskRefs } = composerRef.current?.getContent() ?? {
      text: '',
      taskRefs: [],
    };

    if (!text || loading) {
      return;
    }

    const userMessage: ChatMessage = { role: 'user', content: text };
    const conversationMessages = messages.filter(
      (message) => !isLocalWelcomeMessage(message),
    );
    const nextMessages: ChatMessage[] = [...conversationMessages, userMessage];
    composerRef.current?.clear();
    setLoading(true);
    setError(null);

    try {
      // Ensure conversation before optimistic append so create-new cannot wipe the bubble.
      const conversationId = await ensureActiveConversation();
      appendLocalMessage(userMessage);
      appendLocalMessage({ role: 'assistant', content: '' });

      let streamedContent = '';
      const response = await streamChatMessage(
        {
          messages: nextMessages,
          organizationId: currentOrgId ?? undefined,
          projectId: currentProjectId ?? undefined,
          conversationId,
          taskRefs,
        },
        {
          onToken: (delta) => {
            streamedContent += delta;
            updateLastAssistantMessage(streamedContent);
          },
        },
      );

      updateLastAssistantMessage(response.message, response.usedTools ?? []);
      await refreshConversations();
    } catch (err) {
      setError(formatUserError(err, WEB_ERROR.CHAT_REQUEST));
    } finally {
      setLoading(false);
    }
  }

  const activeConversation = conversations.find(
    (conversation) => conversation.id === activeConversationId,
  );

  const panelTransition = reducedMotion ? base : chatPanelSpringTransition;
  const fabIconTransition = reducedMotion
    ? fast
    : { type: 'spring' as const, stiffness: 520, damping: 28, mass: 0.7 };

  async function handleCloseConversation(conversationId: string) {
    if (closingConversationId) {
      return;
    }

    setClosingConversationId(conversationId);
    setError(null);

    try {
      await removeConversation(conversationId);
    } catch (err) {
      setError(formatUserError(err, WEB_ERROR.SAVE, { thing: 'this conversation' }));
    } finally {
      setClosingConversationId(null);
    }
  }

  return (
    <LayoutGroup id="chat-widget">
      <div
        className={`chat-widget-root${chatOpen ? ' is-open' : ''}${
          isMobileShell && chatOpen ? ' is-full-page' : ''
        }${isMobileShell ? ' is-mobile-shell' : ''}`}
      >
        <AnimatePresence>
          {chatOpen ? (
            <motion.section
              key="chat-panel"
              id={panelId}
              className={`chat-widget-panel${isMobileShell ? ' is-full-page' : ''}`}
              role="dialog"
              aria-modal={isMobileShell ? true : false}
              aria-label="Arc Todo assistant"
              variants={chatPanelVariants}
              initial="hidden"
              animate="visible"
              exit="exit"
              transition={panelTransition}
            >
            {isMobileShell ? (
              <div className="chat-widget-mobile-header">
                <Button
                  variant="quiet"
                  icon="chevron-left"
                  className="chat-widget-back ios-haptic-host"
                  onClick={() => setChatOpen(false)}
                >
                  Back
                  <IosHapticHit />
                </Button>
                <span className="chat-widget-mobile-title">Chatbot</span>
              </div>
            ) : null}
            <div className="chat-widget-tabs">
              {loadingConversations ? (
                <span className="chat-widget-tab-placeholder">Loading...</span>
              ) : (
                <Tabs
                  className="chat-widget-tab-list"
                  size="sm"
                  label="Conversations"
                  idBase={TAB_ID_BASE}
                  tabs={visibleConversations.map((conversation) => ({
                    id: conversation.id,
                    label: formatConversationDisplayTitle(conversation.title),
                  }))}
                  selected={activeConversationId ?? ''}
                  onSelect={(id) => void selectConversation(id)}
                  onClose={(id) => void handleCloseConversation(id)}
                />
              )}

              {overflowConversations.length > 0 ? (
                <>
                  <IconButton
                    ref={overflowTriggerRef}
                    icon="more-vertical"
                    label="More conversations"
                    variant="quiet"
                    size="sm"
                    aria-haspopup="menu"
                    aria-expanded={overflowOpen}
                    onClick={() => setOverflowOpen((open) => !open)}
                  />
                  {overflowOpen ? (
                    <Popover
                      role="menu"
                      label="More conversations"
                      anchor={overflowTriggerRef}
                      onClose={() => setOverflowOpen(false)}
                    >
                      {overflowConversations.map((conversation) => (
                        <MenuRow
                          key={conversation.id}
                          label={formatConversationDisplayTitle(conversation.title)}
                          onSelect={() => {
                            setOverflowOpen(false);
                            void selectOverflowConversation(conversation.id);
                          }}
                        />
                      ))}
                    </Popover>
                  ) : null}
                </>
              ) : null}

              <IconButton
                icon="plus"
                label="New conversation"
                variant="quiet"
                size="sm"
                onClick={() => void createNewConversation()}
              />
              {!isMobileShell ? (
                <ChatLauncherButton
                  chatOpen={chatOpen}
                  iconOpen={launcherIconOpen}
                  panelId={panelId}
                  fabIconTransition={fabIconTransition}
                  onToggle={() => setChatOpen(!chatOpen)}
                />
              ) : null}
            </div>

            <div
              className="chat-widget-messages"
              aria-live="polite"
              {...(activeConversationId
                ? {
                    role: 'tabpanel',
                    id: `${TAB_ID_BASE}-${activeConversationId}-panel`,
                    'aria-labelledby': `${TAB_ID_BASE}-${activeConversationId}`,
                  }
                : null)}
            >
              {loadingMessages ? (
                <p className="chat-widget-loading">Loading conversation...</p>
              ) : messages.length === 0 ? (
                <EmptyState
                  title="No messages yet"
                  body="Ask about your tasks and projects."
                />
              ) : (
                messages.map((message, index) => {
                  const isStreamingPlaceholder =
                    loading &&
                    message.role === 'assistant' &&
                    !message.content &&
                    index === messages.length - 1;

                  return (
                    <motion.div
                      key={`${message.role}-${index}-${message.content.slice(0, 24)}`}
                      className="chat-widget-message"
                      variants={chatMessageVariants}
                      initial="hidden"
                      animate="visible"
                      transition={fast}
                    >
                      <ChatBubble
                        size="sm"
                        from={message.role === 'user' ? 'user' : 'agent'}
                        meta={message.role === 'user' ? 'You' : 'Assistant'}
                      >
                        {isStreamingPlaceholder ? (
                          <TypingIndicator />
                        ) : (
                          <MessageBody content={message.content} />
                        )}
                      </ChatBubble>
                    </motion.div>
                  );
                })
              )}

              <div ref={messagesEndRef} />
            </div>

            {error ? <Notice tone="danger" className="chat-widget-error" title={error} /> : null}

            <form
              className="chat-widget-composer"
              onSubmit={(event) => {
                event.preventDefault();
                void handleSubmit();
              }}
            >
              <ChatComposer
                ref={composerRef}
                placeholder={
                  activeConversation
                    ? `Message in ${formatConversationDisplayTitle(activeConversation.title)}...`
                    : 'Ask about your tasks...'
                }
                disabled={loading || loadingMessages}
                onSubmit={() => void handleSubmit()}
              />
              <div className="chat-widget-composer-actions">
                <Button variant="primary"
                  type="submit"
                  className="chat-widget-send"
                  disabled={loading || loadingMessages}
                  busy={loading}
                >
                  {loading ? 'Sending...' : 'Send'}
                </Button>
              </div>
            </form>
          </motion.section>
        ) : null}
      </AnimatePresence>
      </div>

      {/* Mobile shell: FAB owns chat entry — hide floating bubble launcher. */}
      {!chatOpen && !isMobileShell ? (
        <ChatLauncherButton
          chatOpen={chatOpen}
          iconOpen={launcherIconOpen}
          panelId={panelId}
          fabIconTransition={fabIconTransition}
          onToggle={() => setChatOpen(!chatOpen)}
          buttonRef={launcherRef}
        />
      ) : null}
    </LayoutGroup>
  );
}
