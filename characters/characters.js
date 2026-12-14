/* ==============================================================
   РЕЕСТР ПЕРСОНАЖЕЙ
   Хранит выбранного героя и сообщает игре, чей профиль активен.
   ============================================================== */
const CharacterRegistry = (() => {
  const STORAGE_KEY = 'spaceSweeper.character';
  const LIST = [DanteCharacter, NeroCharacter];
  let currentId = 'dante';

  function get(id) {
    return LIST.find(character => character.id === id) || null;
  }

  function current() {
    return get(currentId) || LIST[0];
  }

  function apply() {
    if (typeof document !== 'undefined' && document.body) {
      document.body.dataset.character = currentId;
    }
  }

  function select(id) {
    if (id === currentId || !get(id)) return false;
    currentId = id;
    apply();
    try {
      localStorage.setItem(STORAGE_KEY, currentId);
    } catch (e) { /* localStorage может быть недоступен */ }
    document.dispatchEvent(new CustomEvent('character-changed', {
      detail: { id: currentId, character: current() }
    }));
    return true;
  }

  // Восстановление выбора после перезагрузки страницы
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved && get(saved)) currentId = saved;
  } catch (e) { /* localStorage может быть недоступен */ }
  apply();

  return {
    list: () => LIST.slice(),
    get,
    current,
    getCurrentId: () => currentId,
    select
  };
})();
