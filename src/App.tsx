import React, { useEffect, useRef, useState } from 'react';
import { ScreenMode, SkillCard, UserAuth } from './types';
import { Header } from './components/Header';
import { LandingHero } from './components/LandingHero';
import { ExperienceInputScreen } from './components/ExperienceInputScreen';
import { AbilityCardVerificationScreen } from './components/AbilityCardVerificationScreen';
import { CareerExploreScreen } from './components/CareerExploreScreen';
import { DynamicTrialTaskScreen } from './components/DynamicTrialTaskScreen';
import { AuthModal } from './components/AuthModal';
import { CardDetailModal } from './components/CardDetailModal';
import { CareerWikiModal } from './components/CareerWikiModal';
import { ExampleShowcaseModal } from './components/ExampleShowcaseModal';
import { FigmaGuideModal } from './components/FigmaGuideModal';
import { UserProfileScreen } from './components/UserProfileScreen';
import { StageTransition } from './components/StageTransition';
import { AppModeSwitcher } from './components/AppModeSwitcher';
import { GrowthCompanionWidget } from './components/GrowthCompanionWidget';
import { saveHypotheses } from './api/hypotheses';
import { UnsureAbilitiesPanel } from './components/UnsureAbilitiesPanel';
import { mapSkillCardToApiProposal } from './features/profile/profileAdapter';
import { useHypotheses } from './hooks/useHypotheses';
import { useProfileCards } from './hooks/useProfileCards';
import type { ApiAbilityHypothesis, ApiCareerRecommendation, ApiExperienceSummary, ProfileCardPatchRequest, TrialTaskId } from './types/api';
import { loadDemoProgress, saveDemoProgress } from './services/demoProgress';
import { createCareerSelectionSignature } from './services/careerRecommendationState';
import { loadAppMode, saveAppMode, type AppMode } from './services/appMode';
import { clearLegacyDemoTrialSessionStorage, resetDemoReplayStorage } from './services/demoReplay';
import { resetPendingDemoTrialLoads } from './hooks/useDynamicTrialTask';
import {
  DEMO_CAREER_RECOMMENDATION,
  DEMO_EXPERIENCE_TEXT,
  DEMO_PROFILE_EVIDENCE,
  DEMO_SKILL_CARDS,
} from './data/demoMode';
import { AnimatePresence, MotionConfig } from 'motion/react';
import { auditEvent, clearAccessToken, getAccessToken } from './api/client';
import { clearProfileMemory } from './api/profile';
import { clearCurrentUserMemoryStorage } from './services/userMemory';
import { getCurrentUser, logout as logoutAccount } from './api/auth';
import type { AuthSession } from './api/auth';

function mergeCardsById(existing: SkillCard[], incoming: SkillCard[]): SkillCard[] {
  const cardsById = new Map(existing.map(card => [card.id, card]));
  incoming.forEach(card => cardsById.set(card.id, card));
  return Array.from(cardsById.values());
}

export default function App() {
  const [initialAppMode] = useState(loadAppMode);
  const [initialProgress] = useState(() => loadDemoProgress(
    initialAppMode,
    initialAppMode === 'demo'
      ? {
          draftCards: DEMO_SKILL_CARDS.slice(0, 3),
        }
      : {},
    window.localStorage,
    initialAppMode === 'use' ? null : undefined,
  ));
  const [appMode, setAppMode] = useState<AppMode>(initialAppMode);
  const [currentScreen, setCurrentScreen] = useState<ScreenMode>(initialProgress.currentScreen);
  const [selectedTrialTaskId, setSelectedTrialTaskId] = useState<TrialTaskId>(initialProgress.selectedTrialTaskId);
  const [careerSelectedCardIds, setCareerSelectedCardIds] = useState<string[]>(initialProgress.careerSelectedCardIds);
  const [careerRecommendation, setCareerRecommendation] = useState<ApiCareerRecommendation | null>(initialProgress.careerRecommendation);
  const [careerRecommendationCardSignature, setCareerRecommendationCardSignature] = useState<string | null>(initialProgress.careerRecommendationCardSignature);
  const [unlockedCards, setUnlockedCards] = useState<SkillCard[]>([]);
  const [demoUnlockedCards, setDemoUnlockedCards] = useState<SkillCard[]>([]);
  const [draftCards, setDraftCards] = useState<SkillCard[]>(initialProgress.draftCards);
  const [draftExperience, setDraftExperience] = useState<ApiExperienceSummary | null>(initialProgress.draftExperience);
  const [demoReplayId, setDemoReplayId] = useState(0);
  const [profileFocusRequest, setProfileFocusRequest] = useState(0);
  const [profileNewConversationRequest, setProfileNewConversationRequest] = useState(0);
  const [isAuthOpen, setIsAuthOpen] = useState(false);
  const [pendingScreen, setPendingScreen] = useState<ScreenMode | null>(null);
  const [isWikiOpen, setIsWikiOpen] = useState(false);
  const [isExampleOpen, setIsExampleOpen] = useState(false);
  const [isFigmaGuideOpen, setIsFigmaGuideOpen] = useState(false);
  const [selectedCard, setSelectedCard] = useState<SkillCard | null>(null);
  const [isStageTwoFocusMode, setIsStageTwoFocusMode] = useState<boolean>(false);
  const [auth, setAuth] = useState<UserAuth>({
    isLoggedIn: false,
  });
  const [authChecking, setAuthChecking] = useState(initialAppMode === 'use');
  const authEpochRef = useRef(0);
  const {
    cards: persistedCards,
    version: profileVersion,
    updatedAt: profileUpdatedAt,
    evidence: profileEvidence,
    status: profileStatus,
    ownerId: profileOwnerId,
    refresh: refreshProfile,
    confirmCards,
    updateCard,
    removeCard,
    reset: resetProfile,
  } = useProfileCards(appMode === 'use' && auth.isLoggedIn, auth.user?.id);

  const {
    pending: unsureAbilities,
    ready: hypothesesReady,
    refresh: refreshHypotheses,
  } = useHypotheses(appMode === 'use' && auth.isLoggedIn, auth.user?.id);
  // Kept as a snapshot so the result page survives the list refresh after a decision.
  const [activeHypothesis, setActiveHypothesis] = useState<ApiAbilityHypothesis | null>(null);
  useEffect(() => {
    // Never carry one sign-in's open test into the next.
    if (!auth.user?.id) setActiveHypothesis(null);
  }, [auth.user?.id]);
  const activeHypothesisKey = auth.user?.id
    ? `before-choosing:active-hypothesis:${encodeURIComponent(auth.user.id)}`
    : null;
  const storedHypothesisId = appMode === 'use' && activeHypothesisKey
    ? window.localStorage.getItem(activeHypothesisKey)
    : null;

  useEffect(() => {
    // Resume the test that was open before a page refresh.
    if (!hypothesesReady || !storedHypothesisId || activeHypothesis) return;
    const match = currentScreen === 'stage2'
      ? unsureAbilities.find(item => item.id === storedHypothesisId && item.task_id)
      : undefined;
    if (match) setActiveHypothesis(match);
    if (activeHypothesisKey && !match) {
      window.localStorage.removeItem(activeHypothesisKey);
      setHypothesisStorageRevision(value => value + 1);
    }
  }, [activeHypothesis, activeHypothesisKey, currentScreen, hypothesesReady, storedHypothesisId, unsureAbilities]);
  const [, setHypothesisStorageRevision] = useState(0);

  const clearCareerAdvice = () => {
    setCareerRecommendation(null);
    setCareerRecommendationCardSignature(null);
  };

  const keepUnsure = async (cards: SkillCard[], origin: 'experience' | 'task') => {
    await saveHypotheses(cards.map(mapSkillCardToApiProposal), origin);
    clearCareerAdvice();
    await refreshHypotheses();
  };

  const startHypothesis = (hypothesis: ApiAbilityHypothesis) => {
    if (!hypothesis.task_id) return;
    if (activeHypothesisKey) window.localStorage.setItem(activeHypothesisKey, hypothesis.id);
    setActiveHypothesis(hypothesis);
    setSelectedTrialTaskId(hypothesis.task_id);
    navigateToScreen('stage2');
    window.scrollTo(0, 0);
  };

  const restoreFormalProgress = (userId: string) => {
    const progress = loadDemoProgress('use', {}, window.localStorage, userId);
    setCurrentScreen(progress.currentScreen);
    setSelectedTrialTaskId(progress.selectedTrialTaskId);
    setCareerSelectedCardIds(progress.careerSelectedCardIds);
    setCareerRecommendation(progress.careerRecommendation);
    setCareerRecommendationCardSignature(progress.careerRecommendationCardSignature);
    setDraftCards(progress.draftCards);
    setDraftExperience(progress.draftExperience);
  };

  useEffect(() => {
    clearLegacyDemoTrialSessionStorage();
  }, []);

  useEffect(() => {
    if (appMode === 'use' && auth.isLoggedIn && persistedCards.length > 0) {
      setUnlockedCards(prev => mergeCardsById(prev, persistedCards));
    }
  }, [appMode, auth.isLoggedIn, persistedCards]);

  useEffect(() => {
    if (appMode === 'use' && !auth.user?.id) return;
    saveDemoProgress({
      currentScreen,
      selectedTrialTaskId,
      careerSelectedCardIds,
      careerRecommendation,
      careerRecommendationCardSignature,
      draftCards,
      draftExperience,
    }, appMode, window.localStorage, auth.user?.id);
  }, [appMode, auth.user?.id, careerRecommendation, careerRecommendationCardSignature, careerSelectedCardIds, currentScreen, draftCards, draftExperience, selectedTrialTaskId]);

  useEffect(() => {
    if (appMode !== 'use') return undefined;
    const describe = (element: Element) => {
      const target = element as HTMLElement;
      const label = target.dataset.auditAction || target.getAttribute('aria-label') || target.textContent?.trim() || target.tagName;
      return { label: label.slice(0, 120), target: target.id || target.getAttribute('name') || target.dataset.auditTarget || target.tagName.toLowerCase() };
    };
    const onClick = (event: Event) => {
      const element = (event.target as Element | null)?.closest('button,a,[role="button"]');
      if (!element) return;
      const info = describe(element);
      void auditEvent('ui_click', info.target, { label: info.label });
    };
    const onChange = (event: Event) => {
      const element = (event.target as Element | null)?.closest('input,select,textarea');
      if (!element) return;
      const info = describe(element);
      void auditEvent('ui_change', info.target, { label: info.label, control: element.tagName.toLowerCase() });
    };
    const onSubmit = (event: Event) => {
      const form = (event.target as Element | null)?.closest('form');
      if (!form) return;
      const info = describe(form);
      void auditEvent('ui_submit', info.target, { label: info.label });
    };
    document.addEventListener('click', onClick, true);
    document.addEventListener('change', onChange, true);
    document.addEventListener('submit', onSubmit, true);
    return () => {
      document.removeEventListener('click', onClick, true);
      document.removeEventListener('change', onChange, true);
      document.removeEventListener('submit', onSubmit, true);
    };
  }, [appMode]);

  useEffect(() => {
    if (appMode !== 'use') {
      setAuthChecking(false);
      setIsAuthOpen(false);
      return;
    }
    let active = true;
    const authEpoch = ++authEpochRef.current;
    setAuthChecking(true);
    const token = getAccessToken();
    if (!token) {
      setAuth({ isLoggedIn: false });
      setUnlockedCards([]);
      setAuthChecking(false);
      setIsAuthOpen(false);
      return () => {
        active = false;
      };
    }
    void getCurrentUser()
      .then((user) => {
        if (!active || authEpochRef.current !== authEpoch) return;
        restoreFormalProgress(user.id);
        setAuth({
          isLoggedIn: true,
          user: {
            id: user.id,
            name: user.display_name,
            email: user.email,
            unlockedCards: unlockedCards,
          },
        });
        setIsAuthOpen(false);
      })
      .catch(() => {
        if (!active || authEpochRef.current !== authEpoch) return;
        clearAccessToken();
        setAuth({ isLoggedIn: false });
        setUnlockedCards([]);
        setCurrentScreen('landing');
        setSelectedTrialTaskId('A-02');
        setCareerSelectedCardIds([]);
        setCareerRecommendation(null);
        setCareerRecommendationCardSignature(null);
        setDraftCards([]);
        setDraftExperience(null);
        setIsAuthOpen(false);
      })
      .finally(() => {
        if (active && authEpochRef.current === authEpoch) setAuthChecking(false);
      });
    return () => {
      active = false;
    };
  }, [appMode]);

  useEffect(() => {
    const onAuthRequired = () => {
      if (appMode !== 'use') return;
      authEpochRef.current += 1;
      setAuth({ isLoggedIn: false });
      setUnlockedCards([]);
      setCurrentScreen('landing');
      setSelectedTrialTaskId('A-02');
      setCareerSelectedCardIds([]);
      setCareerRecommendation(null);
      setCareerRecommendationCardSignature(null);
      setDraftCards([]);
      setDraftExperience(null);
      setIsAuthOpen(true);
    };
    window.addEventListener('before-choosing:auth-required', onAuthRequired);
    return () => window.removeEventListener('before-choosing:auth-required', onAuthRequired);
  }, [appMode]);

  const handleAppModeChange = (nextMode: AppMode) => {
    if (nextMode === appMode) return;
    saveDemoProgress({
      currentScreen,
      selectedTrialTaskId,
      careerSelectedCardIds,
      careerRecommendation,
      careerRecommendationCardSignature,
      draftCards,
      draftExperience,
    }, appMode, window.localStorage, auth.user?.id);
    saveAppMode(nextMode);
    setAppMode(nextMode);
    if (nextMode === 'use' && !getAccessToken()) {
      setAuth({ isLoggedIn: false });
      setIsAuthOpen(false);
      setAuthChecking(false);
    }
    if (nextMode === 'demo') {
      setAuthChecking(false);
      setIsAuthOpen(false);
    }
    setIsStageTwoFocusMode(false);
    const progress = loadDemoProgress(
      nextMode,
      nextMode === 'demo'
        ? {
            draftCards: DEMO_SKILL_CARDS.slice(0, 3),
          }
        : {},
      window.localStorage,
      nextMode === 'use' ? auth.user?.id || null : undefined,
    );
    setCurrentScreen(progress.currentScreen);
    setSelectedTrialTaskId(progress.selectedTrialTaskId);
    setCareerSelectedCardIds(progress.careerSelectedCardIds);
    setCareerRecommendation(progress.careerRecommendation);
    setCareerRecommendationCardSignature(progress.careerRecommendationCardSignature);
    setDraftCards(progress.draftCards);
    setDraftExperience(progress.draftExperience);
  };

  const handleReplayDemo = () => {
    resetDemoReplayStorage();
    resetPendingDemoTrialLoads();
    setIsStageTwoFocusMode(false);
    setCurrentScreen('landing');
    setSelectedTrialTaskId('A-02');
    setCareerSelectedCardIds([]);
    setCareerRecommendation(null);
    setCareerRecommendationCardSignature(null);
    setUnlockedCards(persistedCards);
    setDemoUnlockedCards([]);
    setDraftCards(DEMO_SKILL_CARDS.slice(0, 3));
    setDraftExperience(null);
    setIsAuthOpen(false);
    setIsWikiOpen(false);
    setIsExampleOpen(false);
    setIsFigmaGuideOpen(false);
    setSelectedCard(null);
    setDemoReplayId(current => current + 1);
  };

  const handleUpdateProfileCard = async (
    cardId: string,
    patch: ProfileCardPatchRequest,
  ) => {
    const storedCards = await updateCard(cardId, patch);
    setUnlockedCards(prev => mergeCardsById(prev, storedCards));
  };

  const handleDeleteProfileCard = async (cardId: string) => {
    await removeCard(cardId);
    setUnlockedCards(prev => prev.filter(card => card.id !== cardId));
  };

  const handleClearAllMemory = async () => {
    const userId = auth.user?.id;
    if (appMode !== 'use' || !userId) throw new Error('请先登录后再清空记忆。');
    await clearProfileMemory();
    clearCurrentUserMemoryStorage(userId);
    resetProfile();
    setActiveHypothesis(null);
    if (activeHypothesisKey) window.localStorage.removeItem(activeHypothesisKey);
    void refreshHypotheses();
    setUnlockedCards([]);
    setCurrentScreen('landing');
    setSelectedTrialTaskId('A-02');
    setCareerSelectedCardIds([]);
    setCareerRecommendation(null);
    setCareerRecommendationCardSignature(null);
    setDraftCards([]);
    setDraftExperience(null);
    setProfileNewConversationRequest(value => value + 1);
    setSelectedCard(null);
  };

  const handleLoginSuccess = (session: AuthSession) => {
    authEpochRef.current += 1;
    if (appMode !== 'use') {
      saveAppMode('use');
      setAppMode('use');
    }
    setUnlockedCards([]);
    restoreFormalProgress(session.user.id);
    setAuth({
      isLoggedIn: true,
      user: {
        id: session.user.id,
        name: session.user.display_name,
        email: session.user.email,
        unlockedCards: [],
      },
    });
    setAuthChecking(false);
    setIsAuthOpen(false);
    if (pendingScreen) {
      setCurrentScreen(pendingScreen);
      setPendingScreen(null);
    }
  };

  const navigateToScreen = (screen: ScreenMode) => {
    setIsStageTwoFocusMode(false);
    if (screen !== 'stage2') {
      setActiveHypothesis(null);
      if (activeHypothesisKey) window.localStorage.removeItem(activeHypothesisKey);
      void refreshHypotheses();
    }
    if (appMode === 'use' && !auth.isLoggedIn && screen !== 'landing') {
      setPendingScreen(screen);
      setIsAuthOpen(true);
      return;
    }
    setCurrentScreen(screen);
  };

  const handleLogout = async () => {
    const logoutRequest = logoutAccount();
    authEpochRef.current += 1;
    setAuth({ isLoggedIn: false });
    setUnlockedCards([]);
    setCurrentScreen('landing');
    setSelectedTrialTaskId('A-02');
    setCareerSelectedCardIds([]);
    setCareerRecommendation(null);
    setCareerRecommendationCardSignature(null);
    setDraftCards([]);
    setDraftExperience(null);
    setPendingScreen(null);
    setSelectedCard(null);
    setIsStageTwoFocusMode(false);
    if (appMode === 'use') setIsAuthOpen(false);
    try {
      await logoutRequest;
    } catch (cause) {
      console.warn('账号已在本机退出，但服务端会话撤销未完成。', cause);
    }
  };

  const activeCards = appMode === 'demo'
    ? DEMO_SKILL_CARDS
    : auth.isLoggedIn && profileOwnerId === auth.user?.id
      ? persistedCards
      : [];
  const unsurePanel = appMode === 'use'
    ? <UnsureAbilitiesPanel items={unsureAbilities} onStart={startHypothesis} />
    : null;
  const visibleAuth: UserAuth = appMode === 'use' ? auth : { isLoggedIn: false };

  // Dynamic subtle ambient glows matching Craft.do warm paper workspace
  const getScreenBackground = (screen: ScreenMode) => {
    if (screen === 'stage2' && isStageTwoFocusMode) {
      return 'bg-[#18181B]';
    }
    return 'bg-[#FAF9F6]';
  };

  return (
    <MotionConfig reducedMotion="user">
    <div className={`min-h-screen ${getScreenBackground(currentScreen)} text-[#1C1A18] flex flex-col selection:bg-amber-100 selection:text-amber-900 transition-colors duration-150 relative overflow-x-hidden`}>
      
      {/* Subtle Craft Digital Paper Ambient Atmosphere (Soft, warm, restrained) */}
      {!(currentScreen === 'stage2' && isStageTwoFocusMode) && (
        <div className="fixed inset-0 pointer-events-none z-0 overflow-hidden">
          {/* Subtle warm light glow top left */}
          <div className="absolute -top-32 -left-32 w-96 h-96 rounded-full bg-amber-100/25 blur-3xl" />
          {/* Subtle stage-adaptive soft glow top right */}
          <div
            className={`absolute top-0 -right-20 w-[420px] h-[420px] rounded-full blur-3xl transition-colors duration-150 ${
            currentScreen === 'input-experience' || currentScreen === 'verify-cards' ? 'bg-emerald-100/20' :
            currentScreen === 'career-explore' ? 'bg-amber-100/25' :
            currentScreen === 'stage2' ? 'bg-sky-100/20' :
            'bg-orange-100/20'
          }`}
          />
          {/* Subtle bottom center diffuse warmth */}
          <div className="absolute -bottom-40 left-1/2 -translate-x-1/2 w-[600px] h-[300px] rounded-full bg-stone-200/20 blur-3xl" />
        </div>
      )}

      {/* Header - Only hidden when entering Focus Mode inside Stage 2 */}
      {!(currentScreen === 'stage2' && isStageTwoFocusMode) && (
        <Header
          currentScreen={currentScreen}
          onNavigate={(screen) => {
            if (screen === 'auth') {
              setIsAuthOpen(true);
            } else {
              navigateToScreen(screen);
            }
          }}
          onOpenAuth={() => setIsAuthOpen(true)}
          onLogout={handleLogout}
          onOpenFigmaGuide={() => setIsFigmaGuideOpen(true)}
          isLoggedIn={appMode === 'use' && auth.isLoggedIn}
          unlockedCardCount={activeCards.length}
        />
      )}

      {!isStageTwoFocusMode && <AppModeSwitcher appMode={appMode} onChange={handleAppModeChange} onReplayDemo={handleReplayDemo} />}

      {/* Main Screen Router with smooth Craft editorial transitions */}
      <main className="flex-1 relative z-10">
          <AnimatePresence initial={false}>
          {currentScreen === 'landing' && (
            <StageTransition key="landing">
              <LandingHero
                onStartExplore={() => navigateToScreen('input-experience')}
                onOpenWiki={() => setIsWikiOpen(true)}
                onOpenExample={() => navigateToScreen('stage2')}
                onOpenAbout={() => setIsExampleOpen(true)}
                onSelectCard={(card) => setSelectedCard(card)}
                onExploreDirection={() => navigateToScreen('career-explore')}
                onOpenTrial={() => navigateToScreen('stage2')}
                onOpenReport={() => navigateToScreen('report')}
              />
            </StageTransition>
          )}

          {currentScreen === 'input-experience' && (
            <StageTransition key={`input-experience-${appMode}-${auth.user?.id || 'anonymous'}-${demoReplayId}`}>
              <ExperienceInputScreen
                onGenerateCards={(cards, experience) => {
                  setDraftCards(cards);
                  setDraftExperience(experience);
                  navigateToScreen('verify-cards');
                }}
                onBackToLanding={() => navigateToScreen('landing')}
                demoMode={appMode === 'demo'}
                userId={appMode === 'use' ? auth.user?.id : undefined}
                demoCards={DEMO_SKILL_CARDS.slice(0, 3)}
                demoExperienceText={DEMO_EXPERIENCE_TEXT}
                focusRequest={profileFocusRequest}
                newConversationRequest={profileNewConversationRequest}
              />
            </StageTransition>
          )}

          {currentScreen === 'verify-cards' && (
            <StageTransition key={`verify-cards-${appMode}-${demoReplayId}`}>
              <AbilityCardVerificationScreen
                initialCards={draftCards}
                initialExperience={draftExperience}
                allAccumulatedCards={appMode === 'demo' ? demoUnlockedCards : unlockedCards}
                onConfirmAndSaveToPool={async (newCards) => {
                  if (appMode === 'demo') {
                    setDemoUnlockedCards(prev => mergeCardsById(prev, newCards));
                    return;
                  }
                  const storedCards = await confirmCards(newCards);
                  setUnlockedCards(prev => mergeCardsById(prev, storedCards));
                  await refreshHypotheses();
                }}
                onKeepUnsure={appMode === 'use' ? cards => keepUnsure(cards, 'experience') : undefined}
                unsurePanel={unsurePanel}
                onWithdrawConfirmedCard={async (cardId) => {
                  if (appMode === 'demo') {
                    setDemoUnlockedCards(prev => prev.filter(card => card.id !== cardId));
                    return;
                  }
                  await handleDeleteProfileCard(cardId);
                }}
                onContinueSupplement={(mode) => {
                  navigateToScreen('input-experience');
                  if (mode === 'new') setProfileNewConversationRequest(value => value + 1);
                }}
                onStartCareerExplore={() => {
                  navigateToScreen('career-explore');
                }}
                onModifyExperience={() => navigateToScreen('input-experience')}
                onRegenerate={() => navigateToScreen('input-experience')}
                storageNamespace={appMode}
              />
            </StageTransition>
          )}

          {currentScreen === 'career-explore' && (
            <StageTransition key="career-explore">
              <CareerExploreScreen
                confirmedCards={activeCards}
                profileReady={appMode === 'demo' || profileStatus === 'success'}
                initialSelectedCardIds={careerSelectedCardIds}
                initialRecommendation={careerRecommendation}
                initialRecommendationCardSignature={careerRecommendationCardSignature}
                demoRecommendation={appMode === 'demo' ? DEMO_CAREER_RECOMMENDATION : null}
                unsurePanel={unsurePanel}
                onStartStageTwo={(taskId) => {
                  setSelectedTrialTaskId(taskId);
                  navigateToScreen('stage2');
                }}
                onSelectionChange={setCareerSelectedCardIds}
                onRecommendationChange={(nextRecommendation, cardSignature) => {
                  setCareerRecommendation(nextRecommendation);
                  setCareerRecommendationCardSignature(cardSignature);
                }}
                onOpenWikiModal={() => setIsWikiOpen(true)}
                onOpenCardDetail={(card) => setSelectedCard(card)}
              />
            </StageTransition>
          )}

          {currentScreen === 'stage2' && storedHypothesisId && !activeHypothesis && (
            <div key="stage2-restoring" className="grid min-h-[calc(100vh-64px)] place-items-center text-sm text-stone-500">正在准备小任务…</div>
          )}

          {currentScreen === 'stage2' && !(storedHypothesisId && !activeHypothesis) && (
            <StageTransition key={`stage2-${appMode}-${auth.user?.id || 'anonymous'}-${demoReplayId}-${activeHypothesis?.id || 'plain'}`}>
              <DynamicTrialTaskScreen
                taskId={activeHypothesis?.task_id || selectedTrialTaskId}
                hypothesis={activeHypothesis}
                onHypothesisDecided={async () => {
                  if (activeHypothesisKey) window.localStorage.removeItem(activeHypothesisKey);
                  clearCareerAdvice();
                  const storedCards = await refreshProfile();
                  setUnlockedCards(prev => mergeCardsById(prev, storedCards));
                  await refreshHypotheses();
                }}
                onKeepUnsure={appMode === 'use' ? cards => keepUnsure(cards, 'task') : undefined}
                confirmedCards={activeCards}
                demoMode={appMode === 'demo'}
                userId={appMode === 'use' ? auth.user?.id : undefined}
                onBackToExplore={() => navigateToScreen('career-explore')}
                onEnterProfile={() => navigateToScreen('profile')}
                onOpenCardDetail={(card) => setSelectedCard(card)}
                onTaskChange={setSelectedTrialTaskId}
                onTrialComplete={appMode === 'use' ? refreshProfile : undefined}
                onUpdateCardsFromTrial={async (cards) => {
                  if (appMode === 'demo') {
                    setDemoUnlockedCards(prev => mergeCardsById(prev, cards));
                    return;
                  }
                  const storedCards = await confirmCards(cards);
                  setUnlockedCards(prev => mergeCardsById(prev, storedCards));
                }}
                onFocusModeChange={setIsStageTwoFocusMode}
              />
            </StageTransition>
          )}


          {currentScreen === 'report' && (
            <StageTransition key="report">
              <UserProfileScreen
                persistedCards={activeCards}
                profileEvidence={appMode === 'demo' ? DEMO_PROFILE_EVIDENCE : profileEvidence}
                profileVersion={appMode === 'demo' ? 4 : profileVersion}
                profileUpdatedAt={appMode === 'demo' ? DEMO_PROFILE_EVIDENCE[0].created_at : profileUpdatedAt}
                auth={visibleAuth}
                onNavigate={navigateToScreen}
                onOpenCardDetail={(card) => setSelectedCard(card)}
                onUpdateCard={appMode === 'use' ? handleUpdateProfileCard : undefined}
                onDeleteCard={appMode === 'use' ? handleDeleteProfileCard : undefined}
                onClearMemory={appMode === 'use' ? handleClearAllMemory : undefined}
                readOnly={appMode === 'demo'}
                initialArchTab="reports"
              />
            </StageTransition>
          )}

          {currentScreen === 'profile' && (
            <StageTransition key="profile">
              <UserProfileScreen
                persistedCards={activeCards}
                profileEvidence={appMode === 'demo' ? DEMO_PROFILE_EVIDENCE : profileEvidence}
                profileVersion={appMode === 'demo' ? 4 : profileVersion}
                profileUpdatedAt={appMode === 'demo' ? DEMO_PROFILE_EVIDENCE[0].created_at : profileUpdatedAt}
                auth={visibleAuth}
                onNavigate={navigateToScreen}
                onOpenCardDetail={(card) => setSelectedCard(card)}
                onUpdateCard={appMode === 'use' ? handleUpdateProfileCard : undefined}
                onDeleteCard={appMode === 'use' ? handleDeleteProfileCard : undefined}
                onClearMemory={appMode === 'use' ? handleClearAllMemory : undefined}
                readOnly={appMode === 'demo'}
                initialArchTab="insight"
              />
            </StageTransition>
          )}
        </AnimatePresence>
      </main>

      {!isStageTwoFocusMode && (appMode === 'demo' || auth.isLoggedIn) && (
        <GrowthCompanionWidget
          key={`growth-companion-${appMode}-${auth.user?.id || 'anonymous'}-${currentScreen}`}
          demoMode={appMode === 'demo'}
          userId={appMode === 'use' ? auth.user?.id : undefined}
          currentScreen={currentScreen}
          existingCardTitles={activeCards.map(card => card.title)}
          onContinue={() => {
            navigateToScreen('input-experience');
            setProfileFocusRequest(value => value + 1);
          }}
        />
      )}

      {/* Modals & Overlays */}
      <AuthModal
        isOpen={isAuthOpen}
        onClose={() => setIsAuthOpen(false)}
        onLoginSuccess={handleLoginSuccess}
        formalMode={appMode === 'use'}
      />

      <CareerWikiModal
        isOpen={isWikiOpen}
        onClose={() => setIsWikiOpen(false)}
        onSelectCareer={() => {
          setIsWikiOpen(false);
          navigateToScreen('stage2');
        }}
      />

      <ExampleShowcaseModal
        isOpen={isExampleOpen}
        onClose={() => setIsExampleOpen(false)}
        onStartExample={() => {
          setIsExampleOpen(false);
          navigateToScreen('input-experience');
        }}
      />

      <FigmaGuideModal
        isOpen={isFigmaGuideOpen}
        onClose={() => setIsFigmaGuideOpen(false)}
        onSelectStep={(step) => {
          setIsFigmaGuideOpen(false);
          if (step === 1) navigateToScreen('input-experience');
          else if (step === 2) navigateToScreen('career-explore');
          else if (step === 3) navigateToScreen('stage2');
          else if (step === 4) navigateToScreen('stage2');
          else if (step === 5 || step === 6) navigateToScreen('profile');
        }}
      />

      <CardDetailModal
        isOpen={!!selectedCard}
        onClose={() => setSelectedCard(null)}
        card={selectedCard}
      />

    </div>
    </MotionConfig>
  );
}
