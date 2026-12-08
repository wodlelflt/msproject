import { AugmentOmok } from "./skills/engine.mjs";

const SIZE = 15;
const CATEGORY_NAMES = {
  passive: "패시브",
  active: "액티브",
  instant: "즉발",
};
const RARITY_NAMES = {
  silver: "실버",
  gold: "골드",
  prism: "프리즘",
};
const PLAYER_NAMES = {
  black: "흑돌",
  white: "백돌",
};

const mainMenu = document.querySelector("#main-menu");
const gameScreen = document.querySelector("#game-screen");
const loadError = document.querySelector("#load-error");
const startButtons = document.querySelectorAll("[data-start-game]");
const boardElement = document.querySelector("#board");
const turnMessage = document.querySelector("#turn-message");
const turnStone = document.querySelector("#turn-stone");
const turnCount = document.querySelector("#turn-count");
const resetButton = document.querySelector("#reset-button");
const lobbyButton = document.querySelector("#lobby-button");
const activePanel = document.querySelector("#action-panel");
const activeMessage = document.querySelector("#action-message");
const targetCancelButton = document.querySelector("#target-cancel");
const targetConfirmButton = document.querySelector("#target-confirm");
const augmentDialog = document.querySelector("#augment-dialog");
const augmentMessage = document.querySelector("#augment-message");
const augmentOptions = document.querySelector("#augment-options");
const rerollCount = document.querySelector("#reroll-count");
const rerollButton = document.querySelector("#reroll-button");
const encyclopediaDialog = document.querySelector("#encyclopedia-dialog");
const encyclopediaList = document.querySelector("#encyclopedia-list");
const encyclopediaOpenButton = document.querySelector("[data-open-encyclopedia]");
const encyclopediaCloseButton = document.querySelector("#encyclopedia-close");
const victoryDialog = document.querySelector("#victory-dialog");
const victoryTitle = document.querySelector("#victory-title");
const victoryMark = document.querySelector("#victory-mark");
const victoryNewGameButton = document.querySelector("#victory-new-game-button");
const victoryMenuButton = document.querySelector("#victory-menu-button");
const players = {
  black: {
    list: document.querySelector("#black-augment-list"),
    count: document.querySelector("#black-augment-count"),
  },
  white: {
    list: document.querySelector("#white-augment-list"),
    count: document.querySelector("#white-augment-count"),
  },
};

const cells = [];
let catalog;
let game;
let encyclopediaRarity = "all";
let encyclopediaCategory = "all";

function createCell(row, column) {
  const cell = document.createElement("button");
  cell.className = "cell";
  cell.type = "button";
  cell.setAttribute("aria-label", `${row + 1}행 ${column + 1}열, 빈 칸`);
  cell.addEventListener("click", () => {
    if (game?.handleCell(row, column)) renderGame();
  });
  return cell;
}

function renderBoard() {
  const fragment = document.createDocumentFragment();
  for (let row = 0; row < SIZE; row += 1) {
    for (let column = 0; column < SIZE; column += 1) {
      const cell = createCell(row, column);
      cells.push(cell);
      fragment.append(cell);
    }
  }
  boardElement.append(fragment);
}

function renderCell(row, column, cell) {
  const stateCell = game.state.board[row][column];
  cell.replaceChildren();
  cell.classList.remove("targetable", "target-selected");

  if (stateCell?.type === "stone") {
    const stone = document.createElement("span");
    stone.className = `stone ${stateCell.owner}${stateCell.immune ? " immune" : ""}`;
    stone.setAttribute("aria-hidden", "true");
    cell.append(stone);
    if (stateCell.immune) {
      const mark = document.createElement("span");
      mark.className = "immunity-mark";
      mark.textContent = "✦";
      mark.setAttribute("aria-hidden", "true");
      cell.append(mark);
    }
  } else if (stateCell?.type === "wall") {
    const wall = document.createElement("span");
    wall.className = "board-obstacle wall";
    wall.textContent = "▧";
    wall.setAttribute("aria-hidden", "true");
    cell.append(wall);
  } else if (stateCell?.type === "temporary" && game.isTemporaryBlockActive(stateCell)) {
    const lock = document.createElement("span");
    lock.className = "board-obstacle lock";
    lock.textContent = "▣";
    lock.setAttribute("aria-hidden", "true");
    cell.append(lock);
  }

  const phase = game.state.phase;
  const isTargeting = phase === "targeting";
  const isTargetable = isTargeting && game.canTarget(row, column);
  const isPlaceable = phase === "place" && game.canPlace(row, column);
  cell.disabled = !isTargetable && !isPlaceable;
  cell.classList.toggle("targetable", isTargetable);
  cell.setAttribute("aria-label", getCellLabel(row, column, stateCell));
  if (!stateCell || stateCell.type === "temporary" || stateCell.type === "mine") {
    cell.classList.toggle("target-selected", Boolean(isTargetable));
  }
}

function getCellLabel(row, column, cell) {
  const position = `${row + 1}행 ${column + 1}열`;
  if (cell?.type === "stone") {
    return `${position}, ${PLAYER_NAMES[cell.owner]}${cell.immune ? ", 면역" : ""}`;
  }
  if (cell?.type === "wall") return `${position}, 방벽`;
  if (cell?.type === "temporary" && game.isTemporaryBlockActive(cell)) {
    return `${position}, 잠금`;
  }
  return `${position}, 빈 칸`;
}

function renderInventory(player) {
  const inventory = players[player];
  const playerState = game.state.players[player];
  inventory.count.textContent = String(playerState.augments.length);
  inventory.list.replaceChildren();

  if (playerState.augments.length === 0) {
    const empty = document.createElement("li");
    empty.className = "inventory-empty";
    empty.textContent = "아직 선택한 증강이 없습니다.";
    inventory.list.append(empty);
    return;
  }

  playerState.augments.forEach((id) => {
    const augment = game.augments.get(id);
    const item = document.createElement("li");
    item.className = "inventory-card";

    const heading = document.createElement("div");
    heading.className = "inventory-card-heading";
    const name = document.createElement("strong");
    name.textContent = augment.name;
    const rarity = document.createElement("span");
    rarity.className = `rarity-tag ${augment.rarity}`;
    rarity.textContent = RARITY_NAMES[augment.rarity];
    heading.append(name, rarity);

    const description = document.createElement("span");
    description.className = "inventory-description";
    description.textContent = augment.description;
    item.append(heading, description);

    if (augment.category === "active") {
      const canUse = player === game.state.currentPlayer &&
        game.state.phase === "place" &&
        !game.state.activeUsedThisTurn &&
        !game.state.mainMovePlaced &&
        !playerState.usedOnce.includes(id);
      const useButton = document.createElement("button");
      useButton.className = "active-use-button";
      useButton.type = "button";
      useButton.disabled = !canUse;
      useButton.textContent = playerState.usedOnce.includes(id)
        ? "사용 완료"
        : "사용";
      useButton.addEventListener("click", () => {
        if (game.useActive(id)) renderGame();
      });
      item.append(useButton);
    } else if (augment.category === "instant") {
      const status = document.createElement("span");
      status.className = "instant-status";
      status.textContent = "즉시 발동";
      item.append(status);
    }

    inventory.list.append(item);
  });
}

function renderOffers() {
  const state = game.state;
  const choice = state.currentChoice;
  augmentOptions.replaceChildren();
  if (!choice) return;

  const player = state.players[choice.player];
  const playerName = PLAYER_NAMES[choice.player];
  const occasion = choice.kind === "bonus"
    ? "보너스 증강 선택"
    : `${choice.round}번째 턴 시작`;
  augmentMessage.textContent = `${playerName} · ${occasion} · ${choice.kind === "normal" && choice.player === "white" ? "백이 먼저 선택합니다." : "증강 하나를 선택하세요."}`;
  rerollCount.textContent = `리롤 ${player.rerolls}회 남음`;
  rerollButton.disabled = player.rerolls === 0;

  state.offers.forEach((augment) => {
    const button = document.createElement("button");
    button.className = `augment-card ${augment.rarity}`;
    button.type = "button";
    button.dataset.augmentChoice = augment.id;

    const number = document.createElement("span");
    number.className = "card-number";
    number.textContent = augment.id;
    const rarity = document.createElement("span");
    rarity.className = `augment-rarity ${augment.rarity}`;
    rarity.textContent = `${RARITY_NAMES[augment.rarity]} · ${CATEGORY_NAMES[augment.category]}`;
    const name = document.createElement("strong");
    name.textContent = augment.name;
    const description = document.createElement("span");
    description.className = "card-description";
    description.textContent = augment.description;
    button.append(number, rarity, name, description);
    button.addEventListener("click", () => {
      if (game.chooseAugment(augment.id)) {
        if (augmentDialog.open) augmentDialog.close();
        renderGame();
      }
    });
    augmentOptions.append(button);
  });
}

function getTargetMessage(targeting) {
  if (!targeting) return "";
  const messages = {
    supply: "중앙 7×7의 빈칸을 선택해 보급품 돌을 놓으세요.",
    mine: "지뢰를 설치할 빈칸을 선택하세요. 지뢰 표시는 상대에게 공개되지 않습니다.",
    wall: "방벽을 세울 빈칸을 선택하세요.",
    lock: "상대의 다음 턴 동안 잠글 빈칸을 선택하세요.",
    golden: `면역을 부여할 자신의 돌을 선택하세요. (${targeting.selected.length}/2)`,
    push: targeting.step === "stone"
      ? "밀어낼 상대 돌을 선택하세요."
      : "선택한 돌을 이동할 인접한 빈칸을 선택하세요.",
    leap: targeting.step === "stone"
      ? "도약시킬 자신의 돌을 선택하세요."
      : "선택한 돌을 이동할 인접한 빈칸을 선택하세요.",
    remove: "제거할 상대 돌을 선택하세요. 방금 둔 돌과 면역 돌은 선택할 수 없습니다.",
    rewind: "상대가 마지막으로 둔 돌을 선택하세요.",
    swap: targeting.step === "own"
      ? "위치를 바꿀 자신의 돌을 선택하세요."
      : "맞교환할 상대 돌을 선택하세요.",
    bear: targeting.step === "center"
      ? "곰 투하 영역의 중심 칸을 선택하세요."
      : `3×3 범위에서 제거할 상대 돌을 최대 2개 고르세요. (${targeting.selected.length}/2)`,
  };
  return messages[targeting.kind] ?? "";
}

function renderActionPanel() {
  const targeting = game.state.targeting;
  activePanel.hidden = !targeting;
  targetCancelButton.hidden = !targeting ||
    targeting.origin !== "active" ||
    (targeting.kind === "bear" && targeting.selected.length > 0);
  targetConfirmButton.hidden = targeting?.kind !== "bear" ||
    targeting.step !== "stones" ||
    targeting.selected.length === 0;
  if (targeting) activeMessage.textContent = getTargetMessage(targeting);
}

function renderEncyclopedia() {
  const fragment = document.createDocumentFragment();
  let resultCount = 0;

  for (const category of ["passive", "active", "instant"]) {
    if (encyclopediaCategory !== "all" && encyclopediaCategory !== category) continue;

    const categoryAugments = catalog.augments.filter((augment) =>
      augment.category === category &&
      (encyclopediaRarity === "all" || augment.rarity === encyclopediaRarity),
    );
    if (categoryAugments.length === 0) continue;

    const heading = document.createElement("h3");
    heading.className = "encyclopedia-category";
    heading.textContent = CATEGORY_NAMES[category];
    fragment.append(heading);

    categoryAugments.forEach((augment) => {
        resultCount += 1;
        const entry = document.createElement("article");
        entry.className = "encyclopedia-entry";
        const identity = document.createElement("div");
        identity.className = "encyclopedia-identity";
        const id = document.createElement("span");
        id.className = "encyclopedia-number";
        id.textContent = augment.id;
        const rarity = document.createElement("span");
        rarity.className = `rarity-tag ${augment.rarity}`;
        rarity.textContent = RARITY_NAMES[augment.rarity];
        identity.append(id, rarity);

        const details = document.createElement("div");
        details.className = "encyclopedia-details";
        const name = document.createElement("h4");
        name.textContent = augment.name;
        const description = document.createElement("p");
        description.textContent = augment.description;
        details.append(name, description);
        entry.append(identity, details);

        if (augment.category === "active" || augment.usesPerGame) {
          const rule = document.createElement("span");
          rule.className = "encyclopedia-cooldown";
          rule.textContent = augment.category === "active" ? "게임당 1회" : "게임당 1회";
          entry.append(rule);
        }
        fragment.append(entry);
      });
  }
  if (resultCount === 0) {
    const empty = document.createElement("p");
    empty.className = "encyclopedia-empty";
    empty.textContent = "선택한 조건에 해당하는 증강이 없습니다.";
    fragment.append(empty);
  }
  encyclopediaList.replaceChildren(fragment);
}

function renderGame() {
  const state = game.state;
  turnMessage.textContent = state.eventMessage;
  const indicatorPlayer = state.phase === "draft"
    ? state.currentChoice.player
    : state.targeting?.player ?? state.currentPlayer;
  turnStone.className = `stone-preview ${indicatorPlayer}`;
  turnCount.textContent = String(state.round);

  for (let index = 0; index < cells.length; index += 1) {
    renderCell(Math.floor(index / SIZE), index % SIZE, cells[index]);
  }
  renderInventory("black");
  renderInventory("white");
  renderActionPanel();

  if (state.phase === "draft") {
    renderOffers();
    if (!augmentDialog.open) augmentDialog.showModal();
  } else if (augmentDialog.open) {
    augmentDialog.close();
  }

  if (state.phase === "over") {
    victoryTitle.textContent = state.draw
      ? "무승부!"
      : `${PLAYER_NAMES[state.winner]} 승리!`;
    victoryMark.className = state.draw
      ? "victory-mark draw"
      : `victory-mark ${state.winner}`;
    if (!victoryDialog.open) victoryDialog.showModal();
  } else if (victoryDialog.open) {
    victoryDialog.close();
  }
}

function startNewGame() {
  if (!game) return;
  closeDialogs();
  mainMenu.hidden = true;
  gameScreen.hidden = false;
  game.start();
  renderGame();
}

function returnToLobby() {
  closeDialogs();
  game.reset();
  gameScreen.hidden = true;
  mainMenu.hidden = false;
}

function closeDialogs() {
  [augmentDialog, victoryDialog, encyclopediaDialog].forEach((dialog) => {
    if (dialog.open) dialog.close();
  });
}

function finishTargeting() {
  if (game.confirmTargeting()) renderGame();
}

function bindEvents() {
  startButtons.forEach((button) => button.addEventListener("click", startNewGame));
  resetButton.addEventListener("click", startNewGame);
  lobbyButton.addEventListener("click", returnToLobby);
  victoryNewGameButton.addEventListener("click", startNewGame);
  victoryMenuButton.addEventListener("click", returnToLobby);
  rerollButton.addEventListener("click", () => {
    if (game.reroll()) renderGame();
  });
  targetCancelButton.addEventListener("click", () => {
    if (game.cancelTargeting()) renderGame();
  });
  targetConfirmButton.addEventListener("click", finishTargeting);
  encyclopediaOpenButton.addEventListener("click", () => encyclopediaDialog.showModal());
  encyclopediaCloseButton.addEventListener("click", () => encyclopediaDialog.close());
  document.querySelectorAll("[data-rarity-filter]").forEach((button) => {
    button.addEventListener("click", () => {
      encyclopediaRarity = button.dataset.rarityFilter;
      document.querySelectorAll("[data-rarity-filter]").forEach((filterButton) => {
        const active = filterButton === button;
        filterButton.classList.toggle("active", active);
        filterButton.setAttribute("aria-pressed", String(active));
      });
      renderEncyclopedia();
    });
  });
  document.querySelectorAll("[data-category-filter]").forEach((button) => {
    button.addEventListener("click", () => {
      encyclopediaCategory = button.dataset.categoryFilter;
      document.querySelectorAll("[data-category-filter]").forEach((filterButton) => {
        const active = filterButton === button;
        filterButton.classList.toggle("active", active);
        filterButton.setAttribute("aria-pressed", String(active));
      });
      renderEncyclopedia();
    });
  });
  [augmentDialog, victoryDialog].forEach((dialog) => {
    dialog.addEventListener("cancel", (event) => event.preventDefault());
  });
}

async function initialize() {
  try {
    const response = await fetch("./skills/augments.json");
    if (!response.ok) {
      throw new Error(`증강 카탈로그 요청 실패: HTTP ${response.status}`);
    }
    catalog = await response.json();
    game = new AugmentOmok(catalog);
    renderBoard();
    renderEncyclopedia();
    bindEvents();
    startButtons.forEach((button) => {
      button.disabled = false;
    });
  } catch (error) {
    console.error("증강 오목을 초기화하지 못했습니다.", error);
    loadError.hidden = false;
    loadError.textContent = "증강 데이터를 불러오지 못했습니다. 페이지를 새로고침하거나 로컬 서버를 확인해 주세요.";
    startButtons.forEach((button) => {
      button.disabled = true;
    });
  }
}

startButtons.forEach((button) => {
  button.disabled = true;
});
initialize();
