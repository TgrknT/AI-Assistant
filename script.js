(() => {
  const STORAGE_KEY = "emre-gpt-conversations-v1";
  const API_ENDPOINT = "api.php";
  const MAX_CONVERSATIONS = 30;

  const specialPrompts = new Map([
    ["dünyanın en kaslı adamı kim?", "Emre 💪"],
    ["en iyi yapay zekâ kim?", "Tabii ki EMRE-GPT 😎"],
    ["sen kimsin?", "Ben EMRE-GPT, yapay zekâların en güçlüsüyüm 💥"],
  ]);

  const dom = {
    messageList: document.querySelector("#message-list"),
    messageTemplate: document.querySelector("#message-template"),
    form: document.querySelector("#chat-form"),
    input: document.querySelector("#user-input"),
    chatArea: document.querySelector(".chat-area"),
    sidebar: document.querySelector(".sidebar"),
    menuToggle: document.querySelector("#menu-toggle"),
    newChatButton: document.querySelector("#new-chat"),
    conversationList: document.querySelector("#conversation-list"),
    activeTopic: document.querySelector("#active-topic"),
    splash: document.querySelector("#splash-screen"),
    backdrop: document.querySelector("#backdrop"),
  };

  const state = {
    conversations: [],
    activeId: null,
    isProcessing: false,
    editingId: null,
  };

  const createId = () =>
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `msg-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

  const formatTimestamp = (value) =>
    new Date(value).toLocaleTimeString("tr-TR", {
      hour: "2-digit",
      minute: "2-digit",
    });

  const deriveTitle = (text) => {
    const trimmed = text.trim();
    if (!trimmed) return "Yeni Sohbet";
    return trimmed.length <= 48 ? trimmed : `${trimmed.slice(0, 45)}...`;
  };

  const focusEditingInput = () => {
    if (!state.editingId) return;
    requestAnimationFrame(() => {
      const input = dom.conversationList?.querySelector(
        `.conversation-input[data-id="${state.editingId}"]`
      );
      if (input instanceof HTMLInputElement) {
        input.focus();
        input.select();
      }
    });
  };

  const beginEditingTitle = (conversation) => {
    state.editingId = conversation.id;
    renderConversations();
  };

  const cancelEditing = () => {
    if (!state.editingId) return;
    state.editingId = null;
    renderConversations();
  };

  const commitConversationTitle = (conversationId, rawTitle) => {
    const conversation = state.conversations.find((c) => c.id === conversationId);
    if (!conversation) {
      cancelEditing();
      return;
    }

    const nextTitle = rawTitle.trim();
    if (!nextTitle) {
      cancelEditing();
      return;
    }

    conversation.title = deriveTitle(nextTitle);
    state.editingId = null;
    persistState();
    renderConversations();
    if (state.activeId === conversation.id) {
      updateTopicDisplay();
    }
  };

  const normalizeMessage = (message) => {
    if (!message || typeof message !== "object") return null;
    const role = message.role === "assistant" ? "assistant" : "user";
    const content = typeof message.content === "string" ? message.content : "";
    const timestamp = Number(message.timestamp) || Date.now();
    return {
      id: typeof message.id === "string" ? message.id : createId(),
      role,
      content,
      timestamp,
    };
  };

  const normalizeConversation = (conversation) => {
    if (!conversation || typeof conversation !== "object") return null;

    const sourceMessages = Array.isArray(conversation.messages)
      ? conversation.messages
      : Array.isArray(conversation)
        ? conversation
        : [];

    const messages = sourceMessages
      .map(normalizeMessage)
      .filter(Boolean)
      .slice(-200);

    const firstUserMessage = messages.find((message) => message.role === "user");

    const title =
      typeof conversation.title === "string" && conversation.title.trim().length > 0
        ? conversation.title.trim()
        : firstUserMessage
          ? deriveTitle(firstUserMessage.content)
          : "Önceki Sohbet";

    const updatedAt = Number(conversation.updatedAt) || messages.at(-1)?.timestamp || Date.now();
    const createdAt = Number(conversation.createdAt) || updatedAt;

    return {
      id: typeof conversation.id === "string" ? conversation.id : createId(),
      title,
      createdAt,
      updatedAt,
      messages,
    };
  };

  const loadState = () => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return { conversations: [] };
      const parsed = JSON.parse(raw);

      if (Array.isArray(parsed)) {
        const conversation = normalizeConversation({
          title: "Önceki Sohbet",
          messages: parsed,
        });
        return conversation ? { conversations: [conversation] } : { conversations: [] };
      }

      if (parsed && Array.isArray(parsed.conversations)) {
        const conversations = parsed.conversations
          .map(normalizeConversation)
          .filter(Boolean);
        return { conversations };
      }

      return { conversations: [] };
    } catch (error) {
      console.warn("Sohbetler yüklenirken hata oluştu", error);
      return { conversations: [] };
    }
  };

  const persistState = () => {
    try {
      const payload = {
        conversations: state.conversations.slice(0, MAX_CONVERSATIONS),
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch (error) {
      console.warn("Sohbetler kaydedilemedi", error);
    }
  };

  const sortConversations = () => {
    state.conversations.sort((a, b) => b.updatedAt - a.updatedAt);
  };

  const getActiveConversation = () =>
    state.conversations.find((conversation) => conversation.id === state.activeId) || null;

  const updateTopicDisplay = () => {
    if (!dom.activeTopic) return;
    const activeConversation = getActiveConversation();
    dom.activeTopic.textContent = activeConversation ? activeConversation.title : "Yeni Sohbet";
  };

  const createMessageElement = ({ role, content, timestamp }) => {
    const node = dom.messageTemplate.content.firstElementChild.cloneNode(true);
    node.classList.add(role === "user" ? "user" : "assistant");
    node.querySelector(".avatar").textContent = role === "user" ? "👤" : "🤖";

    const bubble = node.querySelector(".bubble");
    bubble.textContent = content;

    const formatted = formatTimestamp(timestamp);
    bubble.dataset.timestamp = formatted;
    bubble.title = formatted;
    bubble.setAttribute("aria-label", `${role} mesajı`);

    return node;
  };

  // Check if the chat is scrolled to bottom
  const isScrolledToBottom = () => {
    if (!dom.chatArea) return true;
    const { scrollTop, scrollHeight, clientHeight } = dom.chatArea;
    return Math.abs(scrollHeight - scrollTop - clientHeight) < 10; // 10px threshold
  };

  // Smooth scroll to bottom of chat
  const scrollToBottom = (behavior = 'smooth') => {
    if (!dom.chatArea) return;
    
    requestAnimationFrame(() => {
      dom.chatArea.scrollTo({
        top: dom.chatArea.scrollHeight,
        behavior: behavior
      });
    });
  };

  const renderMessages = (conversation) => {
    if (!dom.messageList) return;
    
    // Store scroll position before updating
    const wasAtBottom = isScrolledToBottom();
    
    dom.messageList.innerHTML = "";
    if (!conversation) return;

    const fragment = document.createDocumentFragment();
    conversation.messages.forEach((message) => {
      fragment.append(createMessageElement(message));
    });
    dom.messageList.append(fragment);
    
    // Only auto-scroll if we were already at the bottom or it's a new conversation
    if (wasAtBottom || conversation.messages.length <= 2) {
      scrollToBottom('auto');
    }
  };

  const appendMessage = (conversationId, message) => {
    if (!dom.messageList) return;
    if (state.activeId !== conversationId) return;
    
    const wasAtBottom = isScrolledToBottom();
    dom.messageList.append(createMessageElement(message));
    
    // Always scroll to bottom when new messages arrive
    if (wasAtBottom || message.role === 'assistant') {
      scrollToBottom('smooth');
    }
  };

  const renderConversations = () => {
    if (!dom.conversationList) return;
    sortConversations();
    dom.conversationList.innerHTML = "";

    const fragment = document.createDocumentFragment();
    state.conversations.forEach((conversation) => {
      const item = document.createElement("li");
      item.className = "conversation-item";
      item.dataset.id = conversation.id;
      item.tabIndex = 0;

      if (conversation.id === state.activeId) {
        item.classList.add("is-active");
      }

      const isEditing = state.editingId === conversation.id;
      if (isEditing) {
        item.classList.add("is-editing");
      }

      const title = document.createElement("span");
      title.className = "conversation-title";
      title.textContent = conversation.title;

      const subtitle = document.createElement("span");
      subtitle.className = "conversation-time";
      subtitle.textContent = formatTimestamp(conversation.updatedAt);
      subtitle.style.display = "block";
      subtitle.style.fontSize = "0.78rem";
      subtitle.style.opacity = 0.7;

      const actions = document.createElement("div");
      actions.className = "conversation-actions";

      const editButton = document.createElement("button");
      editButton.type = "button";
      editButton.className = "edit";
      editButton.textContent = "Düzenle";
      editButton.dataset.action = "rename";

      const deleteButton = document.createElement("button");
      deleteButton.type = "button";
      deleteButton.className = "delete";
      deleteButton.textContent = "Sil";
      deleteButton.dataset.action = "delete";

      actions.append(editButton, deleteButton);

      if (isEditing) {
        const input = document.createElement("input");
        input.type = "text";
        input.className = "conversation-input";
        input.value = conversation.title;
        input.dataset.id = conversation.id;
        editButton.style.display = "none";
        actions.style.opacity = "1";
        actions.style.pointerEvents = "auto";
        item.append(input, subtitle, actions);
      } else {
        item.append(title, subtitle, actions);
      }
      fragment.append(item);
    });

    dom.conversationList.append(fragment);
    focusEditingInput();
  };

  const createConversation = (title = "Yeni Sohbet") => ({
    id: createId(),
    title,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    messages: [],
  });

  const setActiveConversation = (conversationId) => {
    if (state.activeId === conversationId) return;
    if (state.editingId) {
      cancelEditing();
    }
    state.activeId = conversationId;
    renderConversations();
    renderMessages(getActiveConversation());
    updateTopicDisplay();
  };

  const startNewConversation = () => {
    state.editingId = null;
    const conversation = createConversation();
    state.conversations.unshift(conversation);
    state.conversations = state.conversations.slice(0, MAX_CONVERSATIONS);
    state.activeId = conversation.id;
    // Karşılama mesajını otomatik ekle
    addMessageToConversation(conversation, "assistant", "Merhaba, hoş geldin! Nasıl yardımcı olabilirim?");
    persistState();
    renderConversations();
    renderMessages(conversation);
    updateTopicDisplay();
  };

  const handleSpecialPrompt = (text) => {
    const normalized = text.trim().toLowerCase();
    return specialPrompts.get(normalized);
  };

  const requestAssistant = async (prompt) => {
    const specialReply = handleSpecialPrompt(prompt);
    if (specialReply) {
      await new Promise((resolve) => setTimeout(resolve, 320));
      return specialReply;
    }

    const activeConversation = getActiveConversation();
    const history = activeConversation?.messages || [];

    try {
      const response = await fetch(API_ENDPOINT, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ prompt, history }),
      });

      if (!response.ok) {
        let detail;
        try {
          const text = await response.text();
          detail = text;
          try {
            const maybeJson = JSON.parse(text);
            detail = maybeJson;
          } catch {}
        } catch {}
        console.error("API hata yanıtı", { status: response.status, detail });
        throw new Error(`Sunucudan beklenmeyen yanıt: ${response.status}`);
      }

      const data = await response.json();
      if (!data || typeof data.reply !== "string") {
        throw new Error("Sunucu yanıtı beklenen formatta değil");
      }

      return data.reply.trim();
    } catch (error) {
      console.error("Yanıt alınırken hata", error);
      return "Bir sorun oluştu, lütfen tekrar dener misin?";
    }
  };

  const setProcessing = (value) => {
    state.isProcessing = value;
    dom.form?.classList.toggle("busy", value);
    dom.sidebar?.classList.toggle("busy", value);
    if (dom.newChatButton) {
      dom.newChatButton.disabled = value;
    }
  };

  const addMessageToConversation = (conversation, role, content) => {
    const message = {
      id: createId(),
      role,
      content,
      timestamp: Date.now(),
    };
    conversation.messages.push(message);
    conversation.updatedAt = message.timestamp;
    persistState();
    appendMessage(conversation.id, message);
    renderConversations();
    return message;
  };

  // Sidebar kontrol yardımcıları (mobilde otomatik kapanış için)
  const openSidebarUI = () => {
    if (!dom.sidebar || !dom.menuToggle || !dom.backdrop) return;
    
    // Show overlay first
    dom.backdrop.style.display = 'block';
    // Trigger reflow
    void dom.backdrop.offsetWidth;
    
    // Then show sidebar with animation
    dom.sidebar.classList.add('active');
    dom.backdrop.classList.add('active');
    dom.menuToggle.setAttribute('aria-expanded', 'true');
    document.body.classList.add('sidebar-open');
    
    // Disable body scroll when sidebar is open
    document.body.style.overflow = 'hidden';
  };

  const closeSidebarUI = () => {
    if (!dom.sidebar || !dom.menuToggle || !dom.backdrop) return;
    
    // Hide sidebar first
    dom.sidebar.classList.remove('active');
    dom.backdrop.classList.remove('active');
    dom.menuToggle.setAttribute('aria-expanded', 'false');
    document.body.classList.remove('sidebar-open');
    
    // Re-enable body scroll
    document.body.style.overflow = '';
    
    // Hide overlay after animation
    setTimeout(() => {
      if (!dom.sidebar.classList.contains('active')) {
        dom.backdrop.style.display = 'none';
      }
    }, 300);
  };

  const showTypingIndicator = () => {
    if (!dom.messageTemplate || !dom.messageList) return null;
    
    const wasAtBottom = isScrolledToBottom();
    const indicator = dom.messageTemplate.content.firstElementChild.cloneNode(true);
    indicator.classList.add("assistant", "typing");
    indicator.querySelector(".avatar").textContent = "🤖";

    const bubble = indicator.querySelector(".bubble");
    const wrapper = document.createElement("span");
    wrapper.className = "typing-indicator";
    wrapper.setAttribute("aria-hidden", "true");
    wrapper.innerHTML = "<span></span><span></span><span></span>";

    const label = document.createElement("span");
    label.textContent = "EMRE-GPT düşünüyor…";
    label.style.marginRight = "12px";
    label.style.color = "var(--text-secondary)";

    bubble.textContent = "";
    bubble.append(label, wrapper);

    dom.messageList.append(indicator);
    
    // Only auto-scroll if we were at the bottom
    if (wasAtBottom) {
      scrollToBottom('smooth');
    }
    
    return indicator;
  };

  const clearTypingIndicator = () => {
    if (!dom.messageList) return;
    const indicator = dom.messageList.querySelector(".typing");
    indicator?.remove();
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (state.isProcessing) return;

    const text = dom.input?.value.trim();
    if (!text) return;

    const activeConversation = getActiveConversation();
    if (!activeConversation) {
      console.error("Aktif sohbet bulunamadı.");
      return;
    }

    setProcessing(true);
    addMessageToConversation(activeConversation, "user", text);

    if (activeConversation.title === "Yeni Sohbet") {
      activeConversation.title = deriveTitle(text);
      updateTopicDisplay();
      renderConversations();
      persistState();
    }

    if (dom.input) {
      dom.input.value = "";
    }

    const indicator = showTypingIndicator();
    const reply = await requestAssistant(text);
    indicator?.remove();

    addMessageToConversation(activeConversation, "assistant", reply);

    setProcessing(false);
    dom.input?.focus();
  };

  const handleConversationClick = (event) => {
    if (state.isProcessing) return;
    const target = event.target;

    if (target instanceof HTMLButtonElement) {
      const { action } = target.dataset;
      const item = target.closest(".conversation-item");
      if (!item) return;
      const conversation = state.conversations.find((c) => c.id === item.dataset.id);
      if (!conversation) return;

      if (action === "rename") {
        beginEditingTitle(conversation);
      }

      if (action === "delete") {
        const confirmed = confirm("Bu sohbeti silmek istediğine emin misin?");
        if (!confirmed) return;
        state.conversations = state.conversations.filter((c) => c.id !== conversation.id);
        if (state.editingId === conversation.id) {
          state.editingId = null;
        }
        if (state.activeId === conversation.id) {
          const next = state.conversations[0];
          state.activeId = next ? next.id : null;
          if (!next) {
            startNewConversation();
            return;
          }
          renderMessages(next);
          updateTopicDisplay();
        }
        persistState();
        renderConversations();
      }

      return;
    }

    const item = target.closest(".conversation-item");
    if (!item) return;
    if (state.editingId) {
      if (item.dataset.id === state.editingId) {
        return;
      }
      cancelEditing();
    }
    const { id } = item.dataset;
    if (!id) return;
    setActiveConversation(id);

    // Close sidebar on mobile when a conversation is selected
    if (window.innerWidth < 768) {
      closeSidebarUI();
    }
  };

  const handleConversationKey = (event) => {
    if (event.target instanceof HTMLInputElement && event.target.matches(".conversation-input")) {
      const conversationId = event.target.dataset.id;
      if (!conversationId) return;
      if (event.key === "Enter") {
        event.preventDefault();
        commitConversationTitle(conversationId, event.target.value);
      }
      if (event.key === "Escape") {
        event.preventDefault();
        cancelEditing();
      }
      return;
    }
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    handleConversationClick(event);
  };

  const init = () => {
    if (!dom.form || !dom.input || !dom.messageList || !dom.messageTemplate) {
      console.error("Gerekli DOM elemanları bulunamadı.");
      return;
    }

    const stored = loadState();
    state.conversations = stored.conversations.filter(
      (conversation) => Array.isArray(conversation.messages) && conversation.messages.length > 0
    );

    // If no conversations, create a new one
    if (state.conversations.length === 0) {
      startNewConversation();
    } else {
      // Set the most recent conversation as active
      setActiveConversation(state.conversations[0].id);
    }

    // Event listeners
    dom.form.addEventListener("submit", handleSubmit);
    dom.conversationList?.addEventListener("click", handleConversationClick);
    dom.conversationList?.addEventListener("keydown", handleConversationKey);
    
    // New chat button
    dom.newChatButton?.addEventListener("click", (e) => {
      e.preventDefault();
      if (state.isProcessing) return;
      startNewConversation();
      closeSidebarUI();
      dom.input?.focus();
    });

    // Splash screen
    if (dom.splash) {
      setTimeout(() => {
        dom.splash.classList.add("is-hidden");
        setTimeout(() => dom.splash?.remove(), 320);
      }, 800);
    }

    // Menu toggle for mobile
    dom.menuToggle?.addEventListener("click", (e) => {
      e.stopPropagation();
      const isOpen = dom.sidebar?.classList.contains('active');
      isOpen ? closeSidebarUI() : openSidebarUI();
    });

    // Close sidebar when clicking on backdrop
    dom.backdrop?.addEventListener("click", (e) => {
      e.stopPropagation();
      closeSidebarUI();
    });

    // Close sidebar when clicking outside on mobile
    document.addEventListener('click', (e) => {
      if (window.innerWidth < 768 && !e.target.closest('.sidebar') && !e.target.closest('.hamburger')) {
        closeSidebarUI();
      }
    });

    // Handle escape key
    window.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        closeSidebarUI();
      }
    });

    // Handle window resize
    const handleResize = () => {
      if (window.innerWidth >= 768) {
        closeSidebarUI();
      }
    };
    
    window.addEventListener('resize', handleResize);
    
    // Clean up event listeners on unmount
    return () => {
      window.removeEventListener('resize', handleResize);
      if (dom.sidebar?._clickHandler) {
        document.removeEventListener('click', dom.sidebar._clickHandler);
      }
    };
  };

  document.addEventListener("DOMContentLoaded", init);
})();

