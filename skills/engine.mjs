const SIZE = 15;
const DRAFT_TURNS = [1, 10, 20, 30];
const DIRECTIONS = [
  [0, 1],
  [1, 0],
  [1, 1],
  [1, -1],
];

const otherPlayer = (player) => (player === "black" ? "white" : "black");
const inBounds = (row, column) =>
  row >= 0 && row < SIZE && column >= 0 && column < SIZE;
const distance = (first, second) =>
  Math.max(Math.abs(first.row - second.row), Math.abs(first.column - second.column));

export class AugmentOmok {
  constructor(catalog, random = Math.random) {
    if (!Array.isArray(catalog?.augments) || catalog.augments.length !== 24) {
      throw new TypeError("증강 카탈로그에는 24개의 증강이 필요합니다.");
    }

    this.catalog = catalog;
    this.augments = new Map(catalog.augments.map((augment) => [augment.id, augment]));
    this.random = random;
    this.reset();
  }

  reset() {
    this.state = {
      board: Array.from({ length: SIZE }, () => Array(SIZE).fill(null)),
      players: {
        black: this.createPlayer(),
        white: this.createPlayer(),
      },
      currentPlayer: "black",
      phase: "idle",
      winner: null,
      draw: false,
      round: 0,
      draftQueue: [],
      offers: [],
      currentChoice: null,
      targeting: null,
      activeUsedThisTurn: false,
      mainMovePlaced: false,
      extraRules: [],
      lastPlayed: {
        black: null,
        white: null,
      },
      eventMessage: "",
    };
    return this.state;
  }

  createPlayer() {
    return {
      moves: 0,
      stones: 0,
      augments: [],
      draftedMoves: [],
      draftedRounds: [],
      rerolls: 1,
      usedOnce: [],
      passiveMilestones: [],
    };
  }

  start() {
    this.reset();
    this.state.round = 1;
    this.beginTurn();
    return this.state;
  }

  player(player = this.state.currentPlayer) {
    return this.state.players[player];
  }

  beginTurn() {
    const state = this.state;
    if (state.winner || state.draw) return;

    state.phase = "place";
    state.activeUsedThisTurn = false;
    state.mainMovePlaced = false;
    state.extraRules = [];
    state.targeting = null;
    state.eventMessage = `${state.currentPlayer === "black" ? "흑돌" : "백돌"} 차례`;

    const round = state.round;
    if (!DRAFT_TURNS.includes(round)) {
      return;
    }

    const queue = [];
    if (!state.players.white.draftedRounds.includes(round)) {
      queue.push({ player: "white", round, moveNumber: round, kind: "normal" });
    }
    if (!state.players.black.draftedRounds.includes(round)) {
      queue.push({ player: "black", round, moveNumber: round, kind: "normal" });
    }
    if (queue.length === 0) return;
    this.beginDraft(queue);
  }

  beginDraft(queue) {
    this.state.draftQueue = queue;
    this.showNextChoice();
  }

  showNextChoice() {
    const state = this.state;
    state.targeting = null;
    state.currentChoice = state.draftQueue[0] ?? null;

    if (!state.currentChoice) {
      state.offers = [];
      state.phase = "place";
      state.eventMessage = `${state.currentPlayer === "black" ? "흑돌" : "백돌"} 차례`;
      return;
    }

    state.phase = "draft";
    state.offers = this.drawOffers(state.currentChoice);
    state.eventMessage = `${state.currentChoice.player === "black" ? "흑돌" : "백돌"} 증강 선택`;
  }

  drawOffers(choice, excludedIds = []) {
    const player = this.player(choice.player);
    const owned = new Set(player.augments);
    const excluded = new Set(excludedIds);
    const available = [...this.augments.values()].filter((augment) => {
      if (owned.has(augment.id) || excluded.has(augment.id)) return false;
      if (
        augment.id === "I05" &&
        player.stones >= this.player(otherPlayer(choice.player)).stones
      ) {
        return false;
      }
      if (choice.allowedRarity && augment.rarity !== choice.allowedRarity) return false;
      return true;
    });

    const selection = choice.kind === "normal"
      ? player.draftedRounds.length + 1
      : choice.selectionNumber ?? Math.min(player.draftedRounds.length + 1, 4);
    const chances = this.catalog.draftRules.rarityChancesBySelection.find(
      (item) => item.selection === selection,
    ) ?? this.catalog.draftRules.rarityChancesBySelection.at(-1);
    const offers = [];

    while (offers.length < 3 && available.length > 0) {
      const rarity = choice.allowedRarity ?? this.rollRarity(chances, available);
      const candidates = available.filter((augment) => augment.rarity === rarity);
      const pool = candidates.length > 0 ? candidates : available;
      const index = Math.min(Math.floor(this.random() * pool.length), pool.length - 1);
      const selected = pool[index];
      offers.push(selected);
      available.splice(available.indexOf(selected), 1);
    }
    return offers;
  }

  rollRarity(chances, available) {
    const weights = [
      ["silver", chances.silver],
      ["gold", chances.gold],
      ["prism", chances.prism],
    ].filter(([rarity, weight]) => weight > 0 && available.some((item) => item.rarity === rarity));
    if (weights.length === 0) return available[0].rarity;

    const total = weights.reduce((sum, [, weight]) => sum + weight, 0);
    let roll = this.random() * total;
    for (const [rarity, weight] of weights) {
      roll -= weight;
      if (roll < 0) return rarity;
    }
    return weights.at(-1)[0];
  }

  reroll() {
    const state = this.state;
    if (state.phase !== "draft" || state.offers.length === 0) return false;
    const player = this.player(state.currentChoice.player);
    if (player.rerolls <= 0) return false;
    player.rerolls -= 1;
    state.offers = this.drawOffers(
      state.currentChoice,
      state.offers.map((augment) => augment.id),
    );
    state.eventMessage = "증강 선택지를 다시 뽑았습니다.";
    return true;
  }

  chooseAugment(id) {
    const state = this.state;
    if (state.phase !== "draft" || !state.offers.some((augment) => augment.id === id)) {
      return false;
    }

    const choice = state.draftQueue.shift();
    const augment = this.augments.get(id);
    const player = this.player(choice.player);
    player.augments.push(id);
    if (id === "P01") {
      const firstStone = this.allStones()
        .filter((stone) => stone.owner === choice.player)
        .sort((first, second) => first.order - second.order)[0];
      if (firstStone) firstStone.immune = true;
    }
    if (choice.kind === "normal") {
      player.draftedMoves.push(choice.moveNumber);
      player.draftedRounds.push(choice.round);
    }
    state.eventMessage = `${choice.player === "black" ? "흑돌" : "백돌"}이 ${augment.name}을(를) 획득했습니다.`;
    state.offers = [];

    const target = this.applyAcquisition(choice.player, augment);
    if (target) {
      state.targeting = { ...target, origin: "draft" };
      state.phase = "targeting";
      return true;
    }

    this.showNextChoice();
    return true;
  }

  applyAcquisition(player, augment) {
    const state = this.state;
    const owner = this.player(player);

    switch (augment.id) {
      case "I01":
        return { kind: "supply", player };
      case "I02":
        owner.rerolls += 2;
        state.eventMessage = "리롤 2회를 얻었습니다.";
        return null;
      case "I03":
        state.eventMessage = "재충전 증강을 획득했습니다.";
        return null;
      case "I04":
        return { kind: "mine", player };
      case "I05":
        return { kind: "wall", player };
      case "I06":
        state.draftQueue.unshift({
          player,
          kind: "bonus",
          allowedRarity: "silver",
          selectionNumber: owner.draftedRounds.length,
        });
        return null;
      case "I07":
        return { kind: "golden", player, selected: [] };
      case "I08":
        state.draftQueue.unshift({
          player,
          kind: "bonus",
          allowedRarity: this.random() < 0.5 ? "prism" : "silver",
        });
        return null;
      default:
        return null;
    }
  }

  useActive(id) {
    const state = this.state;
    const player = state.currentPlayer;
    const owner = this.player(player);
    const augment = this.augments.get(id);
    if (
      state.phase !== "place" ||
      state.mainMovePlaced ||
      state.activeUsedThisTurn ||
      !owner.augments.includes(id) ||
      augment?.category !== "active" ||
      owner.usedOnce.includes(id)
    ) {
      return false;
    }

    state.activeUsedThisTurn = true;
    owner.usedOnce.push(id);
    state.eventMessage = `${augment.name} 사용: ${augment.description}`;

    switch (id) {
      case "A01":
        state.targeting = { kind: "push", player, step: "stone" };
        break;
      case "A02":
        state.targeting = { kind: "lock", player };
        break;
      case "A03":
        state.targeting = { kind: "leap", player, step: "stone" };
        break;
      case "A04":
        state.targeting = { kind: "remove", player };
        break;
      case "A05":
        state.targeting = { kind: "swap", player, step: "own" };
        break;
      case "A06":
        state.extraRules.push({ anchor: null, maxDistance: 3 });
        state.eventMessage = "이번 턴에 추가로 한 수를 둡니다. 두 번째 돌은 첫 돌과 같은 직선상 3칸 이내여야 합니다.";
        break;
      case "A07":
        state.targeting = { kind: "rewind", player };
        break;
      case "A08":
        state.targeting = { kind: "bear", player, step: "center", selected: [] };
        break;
      default:
        return false;
    }

    if (state.targeting) state.phase = "targeting";
    if (state.targeting) {
      state.targeting.origin = "active";
      state.targeting.augmentId = id;
    }
    return true;
  }

  canPlace(row, column) {
    const state = this.state;
    if (!inBounds(row, column) || state.phase !== "place") return false;
    const cell = state.board[row][column];
    if (cell?.type === "stone" || cell?.type === "wall") return false;
    if (cell?.type === "temporary" && this.isTemporaryBlockActive(cell)) {
      if (cell.blockedFor === "all" || cell.blockedFor === state.currentPlayer) return false;
    }
    if (cell?.type === "mine" && cell.owner === state.currentPlayer) {
      // The mine owner may occupy their own hidden mine.
    }
    if (state.extraRules.length > 0) {
      const target = { row, column };
      return state.extraRules.every(({ anchor, maxDistance }) => {
        if (!anchor) return true;
        const aligned = anchor.row === row || anchor.column === column ||
          Math.abs(anchor.row - row) === Math.abs(anchor.column - column);
        return aligned && distance(anchor, target) <= maxDistance;
      });
    }
    return true;
  }

  isCellEmpty(row, column) {
    const cell = this.state.board[row][column];
    return !cell || (cell.type === "temporary" && !this.isTemporaryBlockActive(cell));
  }

  isTemporaryBlockActive(cell) {
    return this.player(cell.blockedFor === "all" ? cell.expiresFor : cell.blockedFor).moves <
      cell.untilMove;
  }

  canTarget(row, column) {
    const target = this.state.targeting;
    if (!target || !inBounds(row, column)) return false;
    const cell = this.state.board[row][column];
    const stone = cell?.type === "stone" ? cell : null;
    const enemy = otherPlayer(target.player);
    const notRecentEnemyStone = stone?.owner === enemy && stone.id !== this.state.lastPlayed[enemy]?.id;

    switch (target.kind) {
      case "supply":
        return row >= 4 && row <= 10 && column >= 4 && column <= 10 &&
          this.isCellEmpty(row, column);
      case "mine":
      case "wall":
      case "lock":
        return this.isCellEmpty(row, column);
      case "golden":
        return stone?.owner === target.player && !stone.immune && !target.selected.includes(stone.id);
      case "push":
        if (target.step === "stone") return notRecentEnemyStone && !stone.immune;
        return this.isCellEmpty(row, column) &&
          distance(target.selectedStone, { row, column }) === 1;
      case "leap":
        if (target.step === "stone") return stone?.owner === target.player && !stone.immune;
        return this.isCellEmpty(row, column) &&
          distance(target.selectedStone, { row, column }) === 1;
      case "remove":
        return notRecentEnemyStone && !stone.immune;
      case "rewind":
        return stone?.owner === enemy &&
          stone.id === this.state.lastPlayed[enemy]?.id &&
          !stone.immune;
      case "swap":
        if (target.step === "own") return stone?.owner === target.player && !stone.immune;
        return notRecentEnemyStone && !stone.immune &&
          distance(target.selectedStone, { row, column }) <= 2;
      case "bear":
        if (target.step === "center") return true;
        return notRecentEnemyStone && !stone.immune &&
          target.selected.length < 2 &&
          Math.abs(row - target.center.row) <= 1 &&
          Math.abs(column - target.center.column) <= 1 &&
          !target.selected.includes(stone.id);
      default:
        return false;
    }
  }

  handleCell(row, column) {
    if (this.state.phase === "targeting") return this.handleTarget(row, column);
    return this.place(row, column);
  }

  handleTarget(row, column) {
    if (!this.canTarget(row, column)) return false;
    const target = this.state.targeting;
    const cell = this.state.board[row][column];
    const position = { row, column };

    switch (target.kind) {
      case "supply":
        this.placeBonusStone(target.player, position);
        return this.completeTargeting();
      case "mine":
        this.player(target.player).usedOnce.push("I04");
        this.state.board[row][column] = { type: "mine", owner: target.player };
        this.state.eventMessage = "지뢰를 비공개로 설치했습니다.";
        return this.completeTargeting();
      case "wall":
        this.state.board[row][column] = { type: "wall", owner: target.player };
        this.state.eventMessage = "방벽을 설치했습니다.";
        return this.completeTargeting();
      case "lock":
        this.state.board[row][column] = {
          type: "temporary",
          blockedFor: "all",
          expiresFor: otherPlayer(target.player),
          untilMove: this.player(otherPlayer(target.player)).moves + 1,
          owner: target.player,
        };
        this.state.eventMessage = "상대의 다음 턴 동안 해당 칸을 잠갔습니다.";
        return this.completeTargeting();
      case "golden":
        cell.immune = true;
        target.selected.push(cell.id);
        if (target.selected.length === 2) {
          this.state.eventMessage = "돌 두 개에 영구 면역을 부여했습니다.";
          return this.completeTargeting();
        }
        this.state.eventMessage = "황금 돌 하나를 선택했습니다. 면역을 부여할 돌을 하나 더 고르세요.";
        return true;
      case "push":
      case "leap":
        if (target.step === "stone") {
          target.selectedStone = position;
          target.selectedId = cell.id;
          target.step = "destination";
          this.state.eventMessage = "이동할 인접한 빈칸을 선택하세요.";
          return true;
        }
        return this.moveSelectedStone(target, position);
      case "remove":
      case "rewind": {
        const removed = this.removeStone(cell, target.player, true);
        if (removed && target.kind === "remove" && target.augmentId === "A04") {
          this.state.board[row][column] = {
            type: "temporary",
            blockedFor: otherPlayer(target.player),
            untilMove: this.player(otherPlayer(target.player)).moves + 2,
            owner: target.player,
          };
        }
        if (target.kind === "rewind" && removed) {
          this.state.board[row][column] = {
            type: "temporary",
            blockedFor: otherPlayer(target.player),
            untilMove: this.player(otherPlayer(target.player)).moves + 1,
            owner: target.player,
          };
        }
        if (removed) this.triggerThorn(cell.owner, target.player);
        this.state.eventMessage = removed ? "상대 돌을 제거했습니다." : "단단한 껍질이 제거 효과를 막았습니다.";
        return this.completeTargeting();
      }
      case "swap":
        if (target.step === "own") {
          target.selectedStone = position;
          target.selectedId = cell.id;
          target.step = "enemy";
          this.state.eventMessage = "맞바꿀 상대 돌을 선택하세요.";
          return true;
        }
        return this.swapSelectedStones(target, position);
      case "bear":
        if (target.step === "center") {
          target.center = position;
          target.step = "stones";
          this.state.eventMessage = "3×3 범위에서 제거할 상대 돌을 최대 2개 고르세요. 선택 후 완료를 누르세요.";
          return true;
        }
        if (this.removeStone(cell, target.player, true)) {
          this.triggerThorn(cell.owner, target.player);
        }
        target.selected.push(cell.id);
        this.state.eventMessage = `상대 돌 ${target.selected.length}개를 선택했습니다. 최대 2개까지 고른 뒤 완료를 누르세요.`;
        return true;
      default:
        return false;
    }
  }

  moveSelectedStone(target, destination) {
    const origin = target.selectedStone;
    const stone = this.state.board[origin.row][origin.column];
    const previousLines = this.captureQualifyingLines();
    this.state.board[origin.row][origin.column] = null;
    this.state.board[destination.row][destination.column] = stone;
    stone.position = destination;
    if (this.state.lastPlayed[stone.owner]?.id === stone.id) {
      this.state.lastPlayed[stone.owner] = { id: stone.id, ...destination };
    }
    this.triggerCreatedLines(previousLines);
    if (target.kind === "push") this.triggerThorn(stone.owner, target.player);
    this.state.eventMessage = target.kind === "push" ? "상대 돌을 밀쳤습니다." : "자신의 돌을 도약시켰습니다.";
    return this.completeTargeting();
  }

  swapSelectedStones(target, enemyPosition) {
    const ownPosition = target.selectedStone;
    const ownStone = this.state.board[ownPosition.row][ownPosition.column];
    const enemyStone = this.state.board[enemyPosition.row][enemyPosition.column];
    const previousLines = this.captureQualifyingLines();
    this.state.board[ownPosition.row][ownPosition.column] = enemyStone;
    this.state.board[enemyPosition.row][enemyPosition.column] = ownStone;
    enemyStone.position = ownPosition;
    ownStone.position = enemyPosition;
    if (this.state.lastPlayed[ownStone.owner]?.id === ownStone.id) {
      this.state.lastPlayed[ownStone.owner] = { id: ownStone.id, ...enemyPosition };
    }
    if (this.state.lastPlayed[enemyStone.owner]?.id === enemyStone.id) {
      this.state.lastPlayed[enemyStone.owner] = { id: enemyStone.id, ...ownPosition };
    }
    this.triggerCreatedLines(previousLines);
    this.triggerThorn(enemyStone.owner, target.player);
    this.state.eventMessage = "두 돌의 위치를 교환했습니다.";
    return this.completeTargeting();
  }

  confirmTargeting() {
    const target = this.state.targeting;
    if (target?.kind !== "bear" || target.step !== "stones" || target.selected.length === 0) {
      return false;
    }
    this.state.eventMessage = `곰 투하로 상대 돌 ${target.selected.length}개를 제거했습니다.`;
    return this.completeTargeting();
  }

  cancelTargeting() {
    const target = this.state.targeting;
    if (!target || target.origin !== "active") return false;
    if (target.kind === "bear" && target.selected.length > 0) return false;
    const owner = this.player(target.player);
    const augment = this.augments.get(target.augmentId);
    if (augment.category === "active") {
      owner.usedOnce = owner.usedOnce.filter((id) => id !== target.augmentId);
    }
    this.state.activeUsedThisTurn = false;
    this.state.eventMessage = "액티브 사용을 취소했습니다.";
    this.state.targeting = null;
    this.state.phase = "place";
    return true;
  }

  completeTargeting() {
    const target = this.state.targeting;
    if (!target) return false;
    this.state.targeting = null;
    if (target.origin === "draft") {
      this.showNextChoice();
    } else {
      this.state.phase = "place";
    }
    return true;
  }

  place(row, column) {
    if (!this.canPlace(row, column)) return false;
    const state = this.state;
    const player = state.currentPlayer;
    const owner = this.player(player);
    const cell = state.board[row][column];

    if (cell?.type === "mine" && cell.owner !== player) {
      state.board[row][column] = { type: "wall", owner: cell.owner, source: "mine" };
      owner.moves += 1;
      owner.lastAttempt = { row, column };
      owner.augments.forEach((id) => {
        if (id === "P02" && [5, 10].includes(owner.moves)) owner.rerolls += 1;
      });
      state.eventMessage = "지뢰가 발동했습니다. 해당 칸은 영구 착수 불가입니다.";
      this.finishTurn(player);
      return true;
    }
    if (cell?.type === "mine" && cell.owner === player) state.board[row][column] = null;

    const isExtra = state.mainMovePlaced;
    const previousLines = this.captureQualifyingLines();
    const stone = {
      type: "stone",
      id: `${player}-${owner.moves + 1}-${owner.stones + 1}-${Math.random().toString(36).slice(2, 8)}`,
      owner: player,
      immune: false,
      order: this.totalStones() + 1,
      position: { row, column },
    };
    state.board[row][column] = stone;
    owner.stones += 1;
    owner.lastPlayed = stone.id;
    state.lastPlayed[player] = { id: stone.id, row, column };
    if (!isExtra) {
      owner.moves += 1;
      state.mainMovePlaced = true;
      owner.augments.forEach((id) => {
        if (id === "P02" && [5, 10].includes(owner.moves)) owner.rerolls += 1;
      });
    } else {
      state.extraRules.shift();
    }
    if (owner.augments.includes("P01") && owner.stones === 1) stone.immune = true;
    this.applyStoneCountPassives(player);
    this.triggerCreatedLines(previousLines);
    if (owner.augments.includes("P08") && owner.stones === 15 && !owner.usedOnce.includes("P08")) {
      owner.usedOnce.push("P08");
      state.extraRules.push({ anchor: { row, column }, maxDistance: 4 });
    }
    if (state.extraRules.some(({ anchor }) => !anchor)) {
      state.extraRules = state.extraRules.map((rule) =>
        rule.anchor ? rule : { ...rule, anchor: { row, column } },
      );
    }

    if (state.extraRules.length > 0) {
      if (!this.hasLegalPlacement()) {
        state.extraRules = [];
      } else {
        state.eventMessage = "추가 돌을 놓으세요. 지정된 직선 범위 안의 빈칸만 선택할 수 있습니다.";
        return true;
      }
    }
    if (this.isWinning(player)) return this.finishTurn(player);
    return this.finishTurn(player);
  }

  hasLegalPlacement() {
    return this.state.board.some((line, row) =>
      line.some((_, column) => this.canPlace(row, column)),
    );
  }

  hasAnyPlaceableCell(player) {
    return this.state.board.some((line) =>
      line.some((cell) => {
        if (cell?.type === "stone" || cell?.type === "wall") return false;
        if (cell?.type === "temporary" && this.isTemporaryBlockActive(cell)) {
          return cell.blockedFor !== "all" && cell.blockedFor !== player;
        }
        return true;
      }),
    );
  }

  placeBonusStone(player, position) {
    const owner = this.player(player);
    const previousLines = this.captureQualifyingLines();
    const stone = {
      type: "stone",
      id: `${player}-bonus-${owner.stones + 1}-${Math.random().toString(36).slice(2, 8)}`,
      owner: player,
      immune: false,
      order: this.totalStones() + 1,
      position,
    };
    stone.owner = player;
    this.state.board[position.row][position.column] = stone;
    owner.stones += 1;
    owner.lastPlayed = stone.id;
    this.state.lastPlayed[player] = { id: stone.id, ...position };
    if (owner.augments.includes("P01") && owner.stones === 1) stone.immune = true;
    this.applyStoneCountPassives(player);
    this.triggerCreatedLines(previousLines);
  }

  applyStoneCountPassives(player) {
    const owner = this.player(player);
    if (![5, 10, 15].includes(owner.stones) || owner.passiveMilestones.includes(owner.stones)) return;
    if (!owner.augments.includes("P06")) return;
    owner.passiveMilestones.push(owner.stones);
    const oldest = this.allStones()
      .filter((stone) => stone.owner === player && !stone.immune)
      .sort((first, second) => first.order - second.order)[0];
    if (oldest) oldest.immune = true;
  }

  captureQualifyingLines() {
    const lines = [];
    for (let row = 0; row < SIZE; row += 1) {
      for (let column = 0; column < SIZE; column += 1) {
        const stone = this.state.board[row][column];
        if (stone?.type !== "stone") continue;
        DIRECTIONS.forEach(([rowStep, columnStep], direction) => {
          const previousRow = row - rowStep;
          const previousColumn = column - columnStep;
          if (
            inBounds(previousRow, previousColumn) &&
            this.state.board[previousRow][previousColumn]?.type === "stone" &&
            this.state.board[previousRow][previousColumn]?.owner === stone.owner
          ) {
            return;
          }
          const ids = [];
          let nextRow = row;
          let nextColumn = column;
          while (
            inBounds(nextRow, nextColumn) &&
            this.state.board[nextRow][nextColumn]?.type === "stone" &&
            this.state.board[nextRow][nextColumn].owner === stone.owner
          ) {
            ids.push(this.state.board[nextRow][nextColumn].id);
            nextRow += rowStep;
            nextColumn += columnStep;
          }
          if (ids.length >= 3) lines.push({ owner: stone.owner, direction, ids });
        });
      }
    }
    return lines;
  }

  triggerCreatedLines(previousLines) {
    const currentLines = this.captureQualifyingLines();
    currentLines.forEach((line) => {
      const existed = previousLines.some((previous) =>
        previous.owner === line.owner &&
        previous.direction === line.direction &&
        previous.ids.filter((id) => line.ids.includes(id)).length >= 3,
      );
      if (existed) return;
    });
  }

  totalStones() {
    return this.state.players.black.stones + this.state.players.white.stones;
  }

  allStones() {
    return this.state.board.flat().filter((cell) => cell?.type === "stone");
  }

  removeStone(stone, actor, applyShield = true) {
    if (!stone || stone.type !== "stone" || stone.immune) return false;
    const owner = this.player(stone.owner);
    if (applyShield && owner.augments.includes("P03") && !owner.usedOnce.includes("P03")) {
      owner.usedOnce.push("P03");
      return false;
    }

    const { row, column } = stone.position;
    this.state.board[row][column] = null;
    owner.stones = Math.max(0, owner.stones - 1);
    this.refreshLastPlayed(stone.owner);
    return true;
  }

  refreshLastPlayed(player) {
    const last = this.state.board.flat().filter(
      (cell) => cell?.type === "stone" && cell.owner === player,
    ).sort((first, second) => second.order - first.order)[0];
    this.state.players[player].lastPlayed = last?.id ?? null;
    this.state.lastPlayed[player] = last
      ? { id: last.id, ...last.position }
      : null;
  }

  triggerThorn(affectedPlayer, attacker) {
    const defender = this.player(affectedPlayer);
    if (!defender.augments.includes("P05")) return;
    const lastId = this.player(attacker).lastPlayed;
    if (!lastId) return;
    const lastStone = this.allStones().find((stone) => stone.id === lastId);
    if (lastStone) this.removeStone(lastStone, affectedPlayer, true);
  }

  lineLength(row, column, rowStep, columnStep, player) {
    return 1 +
      this.countDirection(row, column, rowStep, columnStep, player) +
      this.countDirection(row, column, -rowStep, -columnStep, player);
  }

  countDirection(row, column, rowStep, columnStep, player) {
    let count = 0;
    let nextRow = row + rowStep;
    let nextColumn = column + columnStep;
    while (
      inBounds(nextRow, nextColumn) &&
      this.state.board[nextRow][nextColumn]?.type === "stone" &&
      this.state.board[nextRow][nextColumn].owner === player
    ) {
      count += 1;
      nextRow += rowStep;
      nextColumn += columnStep;
    }
    return count;
  }

  isWinning(player) {
    return this.state.board.some((line, row) =>
      line.some((cell, column) =>
        cell?.type === "stone" &&
        cell.owner === player &&
        DIRECTIONS.some(([rowStep, columnStep]) =>
          this.lineLength(row, column, rowStep, columnStep, player) >= 5,
        ),
      ),
    );
  }

  finishTurn(actor) {
    const winners = ["black", "white"].filter((player) => this.isWinning(player));
    if (winners.length === 2) {
      this.state.winner = otherPlayer(actor);
      this.state.phase = "over";
      this.state.eventMessage = "동시 오목: 효과를 사용한 플레이어가 패배했습니다.";
      return true;
    }
    if (winners.length === 1) {
      this.state.winner = winners[0];
      this.state.phase = "over";
      this.state.eventMessage = `${winners[0] === "black" ? "흑돌" : "백돌"} 승리!`;
      return true;
    }

    if (!this.hasAnyPlaceableCell(otherPlayer(actor))) {
      this.state.draw = true;
      this.state.phase = "over";
      this.state.eventMessage = "무승부!";
      return true;
    }

    if (actor === "white") this.state.round += 1;
    this.state.currentPlayer = otherPlayer(actor);
    this.beginTurn();
    return true;
  }

  getCellKind(row, column) {
    const cell = this.state.board[row][column];
    if (cell?.type === "temporary" && !this.isTemporaryBlockActive(cell)) return null;
    return cell?.type ?? null;
  }
}
