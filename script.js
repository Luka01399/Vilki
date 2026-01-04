document.addEventListener('DOMContentLoaded', function() {
    // Конфигурация
    const API_BASE_URL = window.location.origin;
    const AUTO_REFRESH_INTERVAL = 60000; // 60 секунд
    const MAX_MATCHES_PER_PAGE = 200; // Максимальное количество матчей за запрос
    const REQUEST_DELAY = 800; // Задержка между запросами (мс)
    const BATCH_SIZE = 15; // Размер пачки для параллельной обработки
    
    // Элементы
    const elements = {
        apiStatus: document.getElementById('api-status'),
        fetchBtn: document.getElementById('fetch-data-btn'),
        minProfitSlider: document.getElementById('min-profit'),
        profitValue: document.getElementById('profit-value'),
        tableBody: document.getElementById('forks-table-body'),
        loading: document.getElementById('loading-indicator'),
        totalForks: document.getElementById('total-forks'),
        avgProfit: document.getElementById('avg-profit'),
        lastUpdate: document.getElementById('last-update'),
        searchInput: document.getElementById('search'),
        sortSelect: document.getElementById('sort-by'),
        sportFilter: document.getElementById('sport-filter'),
        matchesCount: document.getElementById('matches-count'),
        bookmakersCount: document.getElementById('bookmakers-count')
    };
    
    // Состояние
    let state = {
        allEvents: [],
        allForks: [],
        filteredForks: [],
        isFetching: false,
        isProcessing: false,
        autoRefreshEnabled: true,
        currentPage: 0,
        totalPages: 1,
        activeBookmakers: ['fonbet', 'parimatch', 'marathon', 'liga_stavok', 'bet365', 'winline']
    };
    
    // Инициализация
    init();
    
    async function init() {
        setupEventListeners();
        createProgressBar();
        await checkApiHealth();
        
        // Начальная загрузка данных
        await fetchAllData();
        
        // Автообновление
        setInterval(() => {
            if (state.autoRefreshEnabled && !state.isFetching && !state.isProcessing) {
                fetchAllData();
            }
        }, AUTO_REFRESH_INTERVAL);
    }
    
    function setupEventListeners() {
        elements.fetchBtn.addEventListener('click', () => fetchAllData());
        elements.minProfitSlider.addEventListener('input', updateProfitValue);
        elements.searchInput.addEventListener('input', filterForks);
        elements.sortSelect.addEventListener('change', sortForks);
        elements.sportFilter.addEventListener('change', filterForks);
        
        // Тумблер автообновления
        const autoRefreshToggle = document.createElement('div');
        autoRefreshToggle.className = 'auto-refresh-toggle';
        autoRefreshToggle.innerHTML = `
            <label>
                <input type="checkbox" checked>
                <span>Автообновление (60с)</span>
            </label>
        `;
        elements.fetchBtn.parentNode.appendChild(autoRefreshToggle);
        
        autoRefreshToggle.querySelector('input').addEventListener('change', (e) => {
            state.autoRefreshEnabled = e.target.checked;
        });
        
        // Кнопка глубокого поиска
        const deepSearchBtn = document.createElement('button');
        deepSearchBtn.id = 'deep-search-btn';
        deepSearchBtn.className = 'btn btn-success';
        deepSearchBtn.innerHTML = '<i class="fas fa-search-plus"></i> Полный поиск';
        deepSearchBtn.addEventListener('click', () => startDeepSearch());
        elements.fetchBtn.parentNode.appendChild(deepSearchBtn);
        
        // Кнопка остановки
        const stopBtn = document.createElement('button');
        stopBtn.id = 'stop-search-btn';
        stopBtn.className = 'btn btn-danger';
        stopBtn.innerHTML = '<i class="fas fa-stop"></i> Остановить';
        stopBtn.addEventListener('click', () => stopSearch());
        elements.fetchBtn.parentNode.appendChild(stopBtn);
        stopBtn.style.display = 'none';
    }
    
    function createProgressBar() {
        const progressContainer = document.createElement('div');
        progressContainer.id = 'progress-container';
        progressContainer.className = 'progress-container';
        progressContainer.innerHTML = `
            <div class="progress-header">
                <span>Сканирование матчей</span>
                <span id="progress-percent">0%</span>
            </div>
            <div class="progress-bar-bg">
                <div class="progress-bar-fill" id="progress-bar-fill"></div>
            </div>
            <div class="progress-stats">
                <div>
                    <span id="processed-events">0</span> / 
                    <span id="total-events">0</span> матчей
                </div>
                <div>
                    <span id="forks-count">0</span> вилок найдено
                </div>
                <div>
                    <span id="bookmakers-scanned">0</span> букмекеров
                </div>
            </div>
            <div class="progress-time">
                <span id="time-elapsed">Время: 0с</span>
                <span id="estimated-time">Осталось: ~0с</span>
            </div>
        `;
        
        const controlsContainer = document.querySelector('.controls-container');
        if (controlsContainer) {
            controlsContainer.appendChild(progressContainer);
        }
        
        // Инициализируем элементы прогресса
        elements.progressBar = document.getElementById('progress-bar-fill');
        elements.progressPercent = document.getElementById('progress-percent');
        elements.processedEvents = document.getElementById('processed-events');
        elements.totalEvents = document.getElementById('total-events');
        elements.forksCount = document.getElementById('forks-count');
        elements.bookmakersScanned = document.getElementById('bookmakers-scanned');
        elements.timeElapsed = document.getElementById('time-elapsed');
        elements.estimatedTime = document.getElementById('estimated-time');
    }
    
    function updateProgress(processed, total, forks = 0, bookmakers = 0, elapsed = 0) {
        if (!elements.progressBar) return;
        
        const percent = total > 0 ? Math.round((processed / total) * 100) : 0;
        
        elements.progressBar.style.width = `${percent}%`;
        elements.progressPercent.textContent = `${percent}%`;
        elements.processedEvents.textContent = processed;
        elements.totalEvents.textContent = total;
        elements.forksCount.textContent = forks;
        elements.bookmakersScanned.textContent = bookmakers;
        elements.timeElapsed.textContent = `Время: ${elapsed}с`;
        
        if (percent > 0 && percent < 100) {
            const totalTime = (elapsed / percent) * 100;
            const remaining = Math.round(totalTime - elapsed);
            elements.estimatedTime.textContent = `Осталось: ~${remaining}с`;
        }
        
        // Показываем/скрываем контейнер прогресса
        const container = document.getElementById('progress-container');
        if (container) {
            container.style.display = processed > 0 && processed < total ? 'block' : 'none';
        }
    }
    
    function updateProfitValue() {
        elements.profitValue.textContent = `${parseFloat(elements.minProfitSlider.value).toFixed(1)}%`;
    }
    
    async function checkApiHealth() {
        try {
            const response = await fetch(`${API_BASE_URL}/api/health`);
            const data = await response.json();
            
            updateApiStatus(data.success ? 'connected' : 'error', data.message);
            return data.success;
        } catch (error) {
            updateApiStatus('error', 'API недоступен');
            return false;
        }
    }
    
    function updateApiStatus(status, message = '') {
        const statusConfig = {
            connected: { class: 'connected', icon: 'fa-check-circle', text: 'API подключен' },
            error: { class: 'error', icon: 'fa-exclamation-triangle', text: 'Ошибка' },
            disconnected: { class: 'disconnected', icon: 'fa-times-circle', text: 'Отключен' },
            scanning: { class: 'scanning', icon: 'fa-sync-alt fa-spin', text: 'Сканирование' },
            processing: { class: 'processing', icon: 'fa-cogs fa-spin', text: 'Обработка' }
        };
        
        const config = statusConfig[status] || statusConfig.disconnected;
        
        if (elements.apiStatus) {
            elements.apiStatus.className = `api-status ${config.class}`;
            elements.apiStatus.innerHTML = `
                <i class="fas ${config.icon}"></i>
                <span>${config.text}${message ? ': ' + message : ''}</span>
            `;
        }
    }
    
    let searchStopped = false;
    
    async function fetchAllData() {
        if (state.isFetching || state.isProcessing) return;
        
        searchStopped = false;
        state.isFetching = true;
        state.isProcessing = true;
        state.allEvents = [];
        state.allForks = [];
        
        showLoading(true);
        updateApiStatus('scanning', 'Загрузка всех матчей...');
        
        // Показать кнопку остановки
        document.getElementById('stop-search-btn').style.display = 'inline-block';
        document.getElementById('deep-search-btn').disabled = true;
        
        const startTime = Date.now();
        
        try {
            // 1. Получаем ВСЕ матчи постранично
            await fetchAllEvents();
            
            if (searchStopped) {
                showNotification('Поиск остановлен пользователем', 'warning');
                return;
            }
            
            if (state.allEvents.length === 0) {
                throw new Error('Не удалось загрузить матчи');
            }
            
            updateApiStatus('processing', 'Анализ коэффициентов...');
            
            // 2. Получаем коэффициенты для всех матчей
            const eventsWithOdds = await fetchOddsForAllEvents(state.allEvents);
            
            if (searchStopped) return;
            
            // 3. Рассчитываем вилки
            updateApiStatus('processing', 'Расчет вилок...');
            await calculateForksFromEvents(eventsWithOdds);
            
            // 4. Обрабатываем результаты
            if (state.allForks.length > 0) {
                processData(state.allForks);
                
                const endTime = Date.now();
                const duration = Math.round((endTime - startTime) / 1000);
                
                showNotification(
                    `Найдено ${state.allForks.length} вилок в ${state.allEvents.length} матчах за ${duration} секунд`, 
                    'success'
                );
            } else {
                showNotification('Вилки не найдены. Попробуйте изменить минимальную прибыль.', 'info');
            }
            
        } catch (error) {
            console.error('Ошибка при сканировании:', error);
            showNotification(`Ошибка: ${error.message}`, 'error');
            
            // Пробуем получить данные хотя бы минимальным способом
            try {
                await fetchBasicData();
            } catch (e) {
                console.error('Резервный метод также не сработал:', e);
            }
            
        } finally {
            state.isFetching = false;
            state.isProcessing = false;
            showLoading(false);
            updateApiStatus('connected', 'Готово');
            updateProgress(0, 0, state.allForks.length, state.activeBookmakers.length, 0);
            
            // Скрыть кнопку остановки
            document.getElementById('stop-search-btn').style.display = 'none';
            document.getElementById('deep-search-btn').disabled = false;
        }
    }
    
    function stopSearch() {
        searchStopped = true;
        state.isFetching = false;
        state.isProcessing = false;
        showNotification('Останавливаю поиск...', 'warning');
    }
    
    async function fetchAllEvents() {
        let allEvents = [];
        let page = 0;
        const maxPages = 50; // Ограничение для безопасности
        
        while (!searchStopped && page < maxPages) {
            try {
                const response = await fetch(
                    `${API_BASE_URL}/api/events?page=${page}&limit=${MAX_MATCHES_PER_PAGE}&sports=all`
                );
                
                if (!response.ok) {
                    throw new Error(`HTTP ${response.status}`);
                }
                
                const data = await response.json();
                
                if (data.success && data.events && data.events.length > 0) {
                    allEvents = allEvents.concat(data.events);
                    
                    // Обновляем статистику
                    if (elements.matchesCount) {
                        elements.matchesCount.textContent = allEvents.length;
                    }
                    
                    // Обновляем прогресс
                    updateProgress(allEvents.length, allEvents.length + 100, 0, 0, 0);
                    
                    // Проверяем, есть ли еще страницы
                    if (data.events.length < MAX_MATCHES_PER_PAGE || (data.total && allEvents.length >= data.total)) {
                        break;
                    }
                    
                    page++;
                    
                    // Пауза между запросами
                    await sleep(REQUEST_DELAY);
                    
                } else {
                    break;
                }
                
            } catch (error) {
                console.error(`Ошибка при загрузке страницы ${page}:`, error);
                break;
            }
        }
        
        state.allEvents = allEvents;
        console.log(`Загружено ${allEvents.length} матчей`);
    }
    
    async function fetchOddsForAllEvents(events) {
        const totalEvents = events.length;
        let processed = 0;
        let eventsWithOdds = [];
        
        updateProgress(0, totalEvents, 0, 0, 0);
        
        // Разбиваем события на пачки для параллельной обработки
        for (let i = 0; i < totalEvents; i += BATCH_SIZE) {
            if (searchStopped) break;
            
            const batch = events.slice(i, i + BATCH_SIZE);
            const batchPromises = batch.map(async (event) => {
                try {
                    const eventWithOdds = await fetchOddsForEvent(event);
                    processed++;
                    
                    const elapsed = Math.round((Date.now() - window.searchStartTime) / 1000);
                    updateProgress(processed, totalEvents, 0, state.activeBookmakers.length, elapsed);
                    
                    return eventWithOdds;
                    
                } catch (error) {
                    console.error(`Ошибка при загрузке коэффициентов для события ${event.id}:`, error);
                    processed++;
                    const elapsed = Math.round((Date.now() - window.searchStartTime) / 1000);
                    updateProgress(processed, totalEvents, 0, state.activeBookmakers.length, elapsed);
                    return event;
                }
            });
            
            const batchResults = await Promise.all(batchPromises);
            eventsWithOdds = eventsWithOdds.concat(batchResults);
            
            // Пауза между пачками
            await sleep(REQUEST_DELAY);
        }
        
        return eventsWithOdds;
    }
    
    async function fetchOddsForEvent(event) {
        const eventCopy = { ...event };
        eventCopy.odds = {};
        
        // Получаем коэффициенты от всех активных букмекеров
        const oddsPromises = state.activeBookmakers.map(async (bookmaker) => {
            try {
                const response = await fetch(
                    `${API_BASE_URL}/api/odds/${event.id}/${bookmaker}?timeout=5000`
                );
                
                if (!response.ok) {
                    return { bookmaker, odds: null };
                }
                
                const data = await response.json();
                
                if (data.success && data.odds) {
                    return { bookmaker, odds: data.odds };
                } else {
                    return { bookmaker, odds: null };
                }
                
            } catch (error) {
                console.error(`Ошибка получения коэффициентов от ${bookmaker}:`, error);
                return { bookmaker, odds: null };
            }
        });
        
        const results = await Promise.all(oddsPromises);
        
        // Сохраняем только успешные результаты
        results.forEach(result => {
            if (result.odds) {
                eventCopy.odds[result.bookmaker] = result.odds;
            }
        });
        
        return eventCopy;
    }
    
    async function calculateForksFromEvents(events) {
        const minProfit = parseFloat(elements.minProfitSlider.value);
        let allForks = [];
        let totalComparisons = 0;
        
        // Подсчитываем общее количество сравнений для прогресса
        events.forEach(event => {
            if (event.odds) {
                const bookmakers = Object.keys(event.odds);
                totalComparisons += (bookmakers.length * (bookmakers.length - 1)) / 2;
            }
        });
        
        let comparisonsDone = 0;
        const startTime = Date.now();
        
        // Анализируем каждое событие
        events.forEach(event => {
            if (searchStopped) return;
            if (!event.odds || Object.keys(event.odds).length < 2) return;
            
            const bookmakers = Object.keys(event.odds);
            
            // Сравниваем каждую пару букмекеров
            for (let i = 0; i < bookmakers.length; i++) {
                for (let j = i + 1; j < bookmakers.length; j++) {
                    const bm1 = bookmakers[i];
                    const bm2 = bookmakers[j];
                    const odds1 = event.odds[bm1];
                    const odds2 = event.odds[bm2];
                    
                    // Ищем вилки на всех рынках
                    const forksForPair = findForksInOdds(odds1, odds2, event, bm1, bm2, minProfit);
                    
                    if (forksForPair.length > 0) {
                        allForks = allForks.concat(forksForPair);
                    }
                    
                    comparisonsDone++;
                    
                    // Обновляем прогресс каждые 10 сравнений
                    if (comparisonsDone % 10 === 0) {
                        const elapsed = Math.round((Date.now() - startTime) / 1000);
                        updateProgress(
                            comparisonsDone, 
                            totalComparisons, 
                            allForks.length, 
                            state.activeBookmakers.length, 
                            elapsed
                        );
                    }
                }
            }
        });
        
        state.allForks = allForks;
    }
    
    function findForksInOdds(odds1, odds2, event, bm1, bm2, minProfit) {
        const forks = [];
        
        if (!odds1 || !odds2) return forks;
        
        // Проверяем основные рынки
        const marketsToCheck = ['match_winner', 'total_over_under', 'handicap', 'both_teams_to_score'];
        
        marketsToCheck.forEach(market => {
            if (odds1[market] && odds2[market]) {
                // Для каждого исхода в рынке
                for (let outcomeIndex = 0; outcomeIndex < Math.min(odds1[market].length, odds2[market].length); outcomeIndex++) {
                    const odd1 = parseFloat(odds1[market][outcomeIndex]);
                    const odd2 = parseFloat(odds2[market][outcomeIndex]);
                    
                    if (isValidOdds(odd1) && isValidOdds(odd2)) {
                        const fork = calculateFork(odd1, odd2, event, bm1, bm2, market, outcomeIndex);
                        
                        if (fork && fork.profit >= minProfit) {
                            forks.push(fork);
                        }
                    }
                }
            }
        });
        
        return forks;
    }
    
    function isValidOdds(odd) {
        return !isNaN(odd) && odd > 1 && odd < 100;
    }
    
    function calculateFork(odd1, odd2, event, bm1, bm2, market, outcomeIndex) {
        const forkPercent = (1/odd1 + 1/odd2) * 100;
        const profit = 100 - forkPercent;
        
        if (profit <= 0) return null;
        
        // Рассчитываем оптимальные ставки для гарантированной прибыли
        const totalStake = 10000; // 10,000 руб общая ставка
        const stake1 = (totalStake / odd1) / (1/odd1 + 1/odd2);
        const stake2 = totalStake - stake1;
        const guaranteedProfit = (totalStake / forkPercent) * 100 - totalStake;
        
        // Определяем названия рынков и исходов
        const marketName = getMarketName(market);
        const outcomeName = getOutcomeName(market, outcomeIndex);
        
        return {
            id: `${event.id}-${bm1}-${bm2}-${market}-${outcomeIndex}-${Date.now()}`,
            eventId: event.id,
            name: event.name || `${event.home_team} - ${event.away_team}`,
            homeTeam: event.home_team || 'Команда 1',
            awayTeam: event.away_team || 'Команда 2',
            tournament: event.tournament || event.league_name || 'Турнир',
            sport: event.sport || 'football',
            time: event.start_time ? new Date(event.start_time) : new Date(),
            market: `${marketName}: ${outcomeName}`,
            marketType: market,
            bookmaker1: bm1,
            bookmaker2: bm2,
            odds1: odd1,
            odds2: odd2,
            profit: profit,
            forkPercent: forkPercent,
            totalStake: Math.round(totalStake),
            stake1: Math.round(stake1),
            stake2: Math.round(stake2),
            guaranteedProfit: Math.round(guaranteedProfit),
            guaranteedReturn: Math.round(totalStake + guaranteedProfit),
            eventStatus: event.status || 'upcoming',
            confidence: calculateConfidence(odd1, odd2, profit, event.status)
        };
    }
    
    function calculateConfidence(odd1, odd2, profit, status) {
        let confidence = 60;
        
        // Учитываем прибыль
        confidence += Math.min(profit * 2, 20);
        
        // Учитываем близость к началу матча
        if (status === 'live' || status === 'inprogress') {
            confidence += 10;
        }
        
        // Учитываем разницу в коэффициентах
        const diffRatio = Math.abs(odd1 - odd2) / Math.max(odd1, odd2);
        if (diffRatio > 0.3) confidence -= 15;
        
        return Math.max(30, Math.min(95, confidence));
    }
    
    async function fetchBasicData() {
        // Резервный метод для быстрого поиска
        try {
            const minProfit = elements.minProfitSlider.value;
            const response = await fetch(
                `${API_BASE_URL}/api/forks?min_profit=${minProfit}&limit=500`
            );
            
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            
            const data = await response.json();
            
            if (data.success && data.forks) {
                processData(data.forks);
                showNotification(`Найдено ${data.forks.length} вилок (быстрый поиск)`, 'info');
            }
        } catch (error) {
            console.error('Резервный метод не сработал:', error);
            throw error;
        }
    }
    
    async function startDeepSearch() {
        // Глубокий поиск с минимальной прибылью 0.1%
        const originalMinProfit = elements.minProfitSlider.value;
        elements.minProfitSlider.value = "0.1";
        updateProfitValue();
        
        // Добавляем больше букмекеров для глубокого поиска
        state.activeBookmakers = [
            'fonbet', 'parimatch', 'marathon', 'liga_stavok', 
            'bet365', 'winline', 'betboom', 'tennis_ru', 'pinnacle'
        ];
        
        showNotification('Запущен глубокий поиск по всем букмекерам...', 'info');
        window.searchStartTime = Date.now();
        
        await fetchAllData();
        
        // Восстанавливаем настройки
        elements.minProfitSlider.value = originalMinProfit;
        updateProfitValue();
        state.activeBookmakers = ['fonbet', 'parimatch', 'marathon', 'liga_stavok', 'bet365', 'winline'];
        filterForks();
    }
    
    function processData(forks) {
        if (!Array.isArray(forks)) {
            console.error('Ожидался массив вилок:', forks);
            return;
        }
        
        state.allForks = forks.map(fork => ({
            ...fork,
            id: fork.id || `${fork.eventId}-${Date.now()}`,
            time: fork.time ? new Date(fork.time) : new Date(),
            profit: parseFloat(fork.profit) || 0,
            odds1: parseFloat(fork.odds1) || 0,
            odds2: parseFloat(fork.odds2) || 0
        }));
        
        filterForks();
        updateStats();
        elements.lastUpdate.textContent = new Date().toLocaleTimeString();
    }
    
    function filterForks() {
        const searchTerm = elements.searchInput.value.toLowerCase();
        const sportFilter = elements.sportFilter.value;
        const minProfit = parseFloat(elements.minProfitSlider.value);
        
        state.filteredForks = state.allForks.filter(fork => {
            // Фильтр по минимальной прибыли
            if (fork.profit < minProfit) return false;
            
            // Фильтр по поисковому запросу
            const matchesSearch = !searchTerm || 
                (fork.name && fork.name.toLowerCase().includes(searchTerm)) ||
                (fork.homeTeam && fork.homeTeam.toLowerCase().includes(searchTerm)) ||
                (fork.awayTeam && fork.awayTeam.toLowerCase().includes(searchTerm)) ||
                (fork.tournament && fork.tournament.toLowerCase().includes(searchTerm));
            
            // Фильтр по спорту
            const matchesSport = sportFilter === 'all' || 
                               (fork.sport && fork.sport.toLowerCase() === sportFilter.toLowerCase());
            
            return matchesSearch && matchesSport;
        });
        
        sortForks();
    }
    
    function sortForks() {
        const sortBy = elements.sortSelect.value;
        
        state.filteredForks.sort((a, b) => {
            switch(sortBy) {
                case 'profit-desc': 
                    return b.profit - a.profit;
                case 'profit-asc': 
                    return a.profit - b.profit;
                case 'time': 
                    return a.time - b.time;
                case 'sport': 
                    return (a.sport || '').localeCompare(b.sport || '');
                case 'confidence-desc': 
                    return (b.confidence || 50) - (a.confidence || 50);
                case 'stake-desc':
                    return (b.totalStake || 0) - (a.totalStake || 0);
                default: 
                    return 0;
            }
        });
        
        renderTable();
    }
    
    function renderTable() {
        const forks = state.filteredForks;
        
        if (!forks || forks.length === 0) {
            elements.tableBody.innerHTML = `
                <tr class="empty-row">
                    <td colspan="10">
                        <div class="empty-state">
                            <i class="fas fa-search"></i>
                            <p>Вилок не найдено</p>
                            <div class="empty-actions">
                                <button class="btn btn-primary" onclick="fetchAllData()">
                                    <i class="fas fa-sync-alt"></i> Начать поиск
                                </button>
                                <button class="btn btn-success" onclick="document.querySelector('#deep-search-btn').click()">
                                    <i class="fas fa-search-plus"></i> Глубокий поиск
                                </button>
                            </div>
                        </div>
                    </td>
                </tr>
            `;
            return;
        }
        
        let html = '';
        
        forks.forEach(fork => {
            const profitClass = fork.profit >= 5 ? 'high-profit' : 
                               fork.profit >= 2 ? 'medium-profit' : 
                               fork.profit >= 1 ? 'low-profit' : 'minimal-profit';
            
            const timeStr = fork.time.toLocaleTimeString('ru-RU', { 
                hour: '2-digit', 
                minute: '2-digit',
                day: '2-digit',
                month: '2-digit',
                year: '2-digit'
            });
            
            const sportIcon = getSportIcon(fork.sport);
            const sportName = getSportName(fork.sport);
            
            const confidence = fork.confidence || 50;
            const confidenceClass = confidence >= 80 ? 'high-confidence' :
                                   confidence >= 60 ? 'medium-confidence' : 'low-confidence';
            
            const bookmaker1Name = getBookmakerName(fork.bookmaker1);
            const bookmaker2Name = getBookmakerName(fork.bookmaker2);
            
            const isLive = fork.eventStatus === 'live' || fork.eventStatus === 'inprogress';
            
            html += `
                <tr>
                    <td>
                        <div class="time-cell">${timeStr}</div>
                        ${isLive ? '<div class="live-badge"><i class="fas fa-play-circle"></i> LIVE</div>' : ''}
                        ${confidence ? `<div class="confidence-badge ${confidenceClass}">${confidence}%</div>` : ''}
                    </td>
                    <td>
                        <div class="event-main">
                            <div class="event-name">${escapeHtml(fork.name || `${fork.homeTeam} - ${fork.awayTeam}`)}</div>
                            <div class="event-details">
                                <span class="tournament">${escapeHtml(fork.tournament)}</span>
                                <span class="teams">${escapeHtml(fork.homeTeam)} - ${escapeHtml(fork.awayTeam)}</span>
                            </div>
                        </div>
                    </td>
                    <td>
                        <div class="sport-cell">
                            ${sportIcon}
                            <span>${sportName}</span>
                        </div>
                    </td>
                    <td>${escapeHtml(fork.market)}</td>
                    <td>
                        <div class="odds-cell ${fork.bookmaker1}">
                            <div class="odds-value">${fork.odds1 ? fork.odds1.toFixed(2) : '0.00'}</div>
                            <div class="bookmaker">${bookmaker1Name}</div>
                            <div class="stake-amount">${fork.stake1 ? fork.stake1.toLocaleString('ru-RU') : '0'} ₽</div>
                        </div>
                    </td>
                    <td>
                        <div class="odds-cell ${fork.bookmaker2}">
                            <div class="odds-value">${fork.odds2 ? fork.odds2.toFixed(2) : '0.00'}</div>
                            <div class="bookmaker">${bookmaker2Name}</div>
                            <div class="stake-amount">${fork.stake2 ? fork.stake2.toLocaleString('ru-RU') : '0'} ₽</div>
                        </div>
                    </td>
                    <td class="profit-cell ${profitClass}">
                        <div class="profit-main">
                            <div class="profit-percent">${fork.profit.toFixed(2)}%</div>
                            <div class="profit-amount">+${fork.guaranteedProfit ? fork.guaranteedProfit.toLocaleString('ru-RU') : '0'} ₽</div>
                        </div>
                        <div class="profit-details">
                            <div>Ставка: ${fork.totalStake ? fork.totalStake.toLocaleString('ru-RU') : '0'} ₽</div>
                            <div>Выигрыш: ${fork.guaranteedReturn ? fork.guaranteedReturn.toLocaleString('ru-RU') : '0'} ₽</div>
                            <div>ROI: ${((fork.profit / 100) * 100).toFixed(1)}%</div>
                        </div>
                    </td>
                    <td>
                        <div class="additional-info">
                            <div class="fork-percent">Вилка: ${fork.forkPercent ? fork.forkPercent.toFixed(2) : '0.00'}%</div>
                            <div class="timestamp">Обновлено: ${new Date().toLocaleTimeString('ru-RU', {hour: '2-digit', minute: '2-digit'})}</div>
                        </div>
                    </td>
                    <td>
                        <div class="action-buttons">
                            <button class="bet-btn ${fork.bookmaker1}" 
                                    onclick="placeBet('${fork.bookmaker1}', ${fork.odds1 || 0}, '${escapeHtmlForJS(fork.name)}', '${escapeHtmlForJS(fork.market)}', ${fork.stake1 || 0})">
                                <i class="fas fa-ruble-sign"></i> ${fork.stake1 ? Math.round(fork.stake1) : 0}
                            </button>
                            <button class="bet-btn ${fork.bookmaker2}" 
                                    onclick="placeBet('${fork.bookmaker2}', ${fork.odds2 || 0}, '${escapeHtmlForJS(fork.name)}', '${escapeHtmlForJS(fork.market)}', ${fork.stake2 || 0})">
                                <i class="fas fa-ruble-sign"></i> ${fork.stake2 ? Math.round(fork.stake2) : 0}
                            </button>
                        </div>
                    </td>
                </tr>
            `;
        });
        
        elements.tableBody.innerHTML = html;
    }
    
    function escapeHtml(text) {
        if (!text) return '';
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }
    
    function escapeHtmlForJS(text) {
        if (!text) return '';
        return text
            .replace(/\\/g, '\\\\')
            .replace(/'/g, "\\'")
            .replace(/"/g, '\\"')
            .replace(/\n/g, '\\n')
            .replace(/\r/g, '\\r')
            .replace(/\t/g, '\\t');
    }
    
    function getBookmakerName(bmCode) {
        const names = {
            'fonbet': 'Fonbet',
            'parimatch': 'Parimatch',
            'marathon': 'Marathon',
            'liga_stavok': 'Лига Ставок',
            'bet365': 'Bet365',
            'winline': 'Winline',
            'betboom': 'BetBoom',
            'tennis_ru': 'Теннис Ру',
            'pinnacle': 'Pinnacle'
        };
        return names[bmCode] || bmCode;
    }
    
    function getMarketName(market) {
        const names = {
            'match_winner': 'Победитель',
            'total_over_under': 'Тотал',
            'handicap': 'Фора',
            'both_teams_to_score': 'Обе забьют',
            'double_chance': 'Двойной шанс',
            'correct_score': 'Точный счет'
        };
        return names[market] || market;
    }
    
    function getOutcomeName(market, index) {
        if (market === 'match_winner') {
            return ['П1', 'Ничья', 'П2'][index] || `Исход ${index + 1}`;
        } else if (market === 'total_over_under') {
            return ['Больше', 'Меньше'][index] || `Тотал ${index + 1}`;
        } else if (market === 'handicap') {
            return ['Фора 1', 'Фора 2'][index] || `Фора ${index + 1}`;
        } else {
            return `Исход ${index + 1}`;
        }
    }
    
    function getSportIcon(sport) {
        const icons = {
            'football': 'fa-futbol',
            'soccer': 'fa-futbol',
            'tennis': 'fa-baseball-ball',
            'basketball': 'fa-basketball-ball',
            'hockey': 'fa-hockey-puck',
            'volleyball': 'fa-volleyball-ball',
            'handball': 'fa-basketball',
            'baseball': 'fa-baseball-ball',
            'boxing': 'fa-boxing-glove',
            'mma': 'fa-user-ninja',
            'esports': 'fa-gamepad',
            'formula1': 'fa-flag-checkered'
        };
        return `<i class="fas ${icons[sport] || 'fa-question'}"></i>`;
    }
    
    function getSportName(sport) {
        const names = {
            'football': 'Футбол',
            'soccer': 'Футбол',
            'tennis': 'Теннис',
            'basketball': 'Баскетбол',
            'hockey': 'Хоккей',
            'volleyball': 'Волейбол',
            'handball': 'Гандбол',
            'baseball': 'Бейсбол',
            'boxing': 'Бокс',
            'mma': 'ММА',
            'esports': 'Киберспорт',
            'formula1': 'Формула 1'
        };
        return names[sport] || sport;
    }
    
    function updateStats() {
        const forks = state.filteredForks;
        
        elements.totalForks.textContent = forks.length;
        
        if (forks.length > 0) {
            // Средняя прибыль
            const totalProfit = forks.reduce((sum, f) => sum + (f.profit || 0), 0);
            const avgProfit = totalProfit / forks.length;
            elements.avgProfit.textContent = `${avgProfit.toFixed(2)}%`;
            
            // Максимальная прибыль
            const maxProfit = Math.max(...forks.map(f => f.profit || 0));
            const maxProfitEl = document.getElementById('max-profit');
            if (maxProfitEl) maxProfitEl.textContent = `${maxProfit.toFixed(2)}%`;
            
            // Общая потенциальная прибыль
            const totalPotentialProfit = forks.reduce((sum, f) => sum + (f.guaranteedProfit || 0), 0);
            const totalProfitEl = document.getElementById('total-profit');
            if (totalProfitEl) totalProfitEl.textContent = `${totalPotentialProfit.toLocaleString('ru-RU')} ₽`;
            
            // Количество букмекеров
            if (elements.bookmakersCount) {
                const uniqueBookmakers = new Set();
                forks.forEach(f => {
                    if (f.bookmaker1) uniqueBookmakers.add(f.bookmaker1);
                    if (f.bookmaker2) uniqueBookmakers.add(f.bookmaker2);
                });
                elements.bookmakersCount.textContent = uniqueBookmakers.size;
            }
        }
    }
    
    function showLoading(show) {
        if (show) {
            elements.loading.classList.add('active');
            elements.fetchBtn.disabled = true;
            elements.fetchBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Поиск...';
            window.searchStartTime = Date.now();
        } else {
            elements.loading.classList.remove('active');
            elements.fetchBtn.disabled = false;
            elements.fetchBtn.innerHTML = '<i class="fas fa-sync-alt"></i> Обновить';
        }
    }
    
    function showNotification(message, type = 'info') {
        // Удаляем старые уведомления
        document.querySelectorAll('.notification').forEach(n => {
            n.classList.remove('show');
            setTimeout(() => n.remove(), 300);
        });
        
        const notification = document.createElement('div');
        notification.className = `notification ${type}`;
        notification.innerHTML = `
            <i class="fas ${getNotificationIcon(type)}"></i>
            <span>${message}</span>
            <button onclick="this.parentElement.remove()">
                <i class="fas fa-times"></i>
            </button>
        `;
        
        document.body.appendChild(notification);
        
        // Анимация
        setTimeout(() => notification.classList.add('show'), 10);
        
        // Автоудаление
        if (type !== 'error') {
            setTimeout(() => {
                if (notification.parentNode) {
                    notification.classList.remove('show');
                    setTimeout(() => notification.remove(), 300);
                }
            }, 5000);
        }
    }
    
    function getNotificationIcon(type) {
        const icons = {
            success: 'fa-check-circle',
            error: 'fa-exclamation-circle',
            info: 'fa-info-circle',
            warning: 'fa-exclamation-triangle',
            scanning: 'fa-sync-alt fa-spin'
        };
        return icons[type] || 'fa-info-circle';
    }
    
    // Вспомогательные функции
    function sleep(ms) {
        return new Promise(resolve => setTimeout(resolve, ms));
    }
    
    // Глобальные функции
    window.placeBet = function(bookmaker, odds, event, market, amount) {
        const bookmakerUrls = {
            'fonbet': 'https://www.fonbet.ru',
            'parimatch': 'https://www.parimatch.ru',
            'marathon': 'https://www.marathonbet.ru',
            'liga_stavok': 'https://www.ligastavok.ru',
            'bet365': 'https://www.bet365.com',
            'winline': 'https://www.winline.ru',
            'betboom': 'https://www.betboom.ru',
            'tennis_ru': 'https://www.tennis.ru',
            'pinnacle': 'https://www.pinnacle.com'
        };
        
        const bookmakerName = getBookmakerName(bookmaker);
        const url = bookmakerUrls[bookmaker] || `https://www.${bookmaker}.com`;
        
        const confirmMessage = `РАЗМЕСТИТЬ СТАВКУ?

📊 Букмекер: ${bookmakerName}
🏆 Событие: ${event}
🎯 Исход: ${market}
📈 Коэффициент: ${odds.toFixed(2)}
💰 Сумма: ${amount ? amount.toLocaleString('ru-RU') : 0} ₽
🏆 Потенциальный выигрыш: ${(amount * odds).toFixed(2)} ₽

Открыть сайт букмекера?`;
        
        if (confirm(confirmMessage)) {
            window.open(url, '_blank');
            
            // Логирование ставки
            const betLog = {
                timestamp: new Date().toISOString(),
                bookmaker: bookmakerName,
                event: event,
                market: market,
                odds: odds,
                amount: amount,
                potentialWin: amount * odds,
                profit: (amount * odds) - amount
            };
            
            console.log('Ставка размещена:', betLog);
            
            // Сохраняем в localStorage
            try {
                const betsHistory = JSON.parse(localStorage.getItem('betsHistory') || '[]');
                betsHistory.unshift(betLog);
                if (betsHistory.length > 100) betsHistory.pop();
                localStorage.setItem('betsHistory', JSON.stringify(betsHistory));
            } catch (e) {
                console.error('Ошибка сохранения истории ставок:', e);
            }
            
            showNotification(`Ставка в ${bookmakerName} зарегистрирована!`, 'success');
        }
    };
    
    // Добавляем CSS для новых элементов
    const style = document.createElement('style');
    style.textContent = `
        .progress-container {
            background: linear-gradient(135deg, #1a237e 0%, #283593 100%);
            color: white;
            padding: 15px;
            border-radius: 10px;
            margin-top: 15px;
            border: 1px solid #3949ab;
            display: none;
        }
        
        .progress-header {
            display: flex;
            justify-content: space-between;
            margin-bottom: 10px;
            font-weight: 600;
            font-size: 14px;
        }
        
        .progress-bar-bg {
            background: rgba(255, 255, 255, 0.1);
            height: 12px;
            border-radius: 6px;
            overflow: hidden;
            margin-bottom: 10px;
        }
        
        .progress-bar-fill {
            background: linear-gradient(90deg, #00c853, #64dd17);
            height: 100%;
            width: 0%;
            transition: width 0.3s ease;
            border-radius: 6px;
        }
        
        .progress-stats {
            display: grid;
            grid-template-columns: repeat(3, 1fr);
            gap: 10px;
            margin-bottom: 10px;
            font-size: 13px;
        }
        
        .progress-stats > div {
            background: rgba(255, 255, 255, 0.1);
            padding: 5px 10px;
            border-radius: 5px;
            text-align: center;
        }
        
        .progress-time {
            display: flex;
            justify-content: space-between;
            font-size: 12px;
            opacity: 0.8;
        }
        
        .confidence-badge {
            display: inline-block;
            padding: 2px 8px;
            border-radius: 12px;
            font-size: 11px;
            font-weight: bold;
            margin-top: 5px;
        }
        
        .high-confidence { 
            background: linear-gradient(135deg, #00c853, #64dd17); 
            color: white; 
        }
        
        .medium-confidence { 
            background: linear-gradient(135deg, #ffd600, #ffab00); 
            color: black; 
        }
        
        .low-confidence { 
            background: linear-gradient(135deg, #ff3d00, #dd2c00); 
            color: white; 
        }
        
        .minimal-profit { 
            background: linear-gradient(135deg, #e3f2fd, #bbdefb); 
        }
        
        .stake-amount {
            font-size: 11px;
            color: #666;
            margin-top: 2px;
        }
        
        .timestamp {
            font-size: 11px;
            color: #888;
            margin-top: 5px;
        }
        
        #deep-search-btn, #stop-search-btn {
            margin-left: 10px;
        }
        
        .api-status.scanning, .api-status.processing {
            background: linear-gradient(135deg, #ff6f00, #ff9100) !important;
        }
        
        .api-status.scanning i, .api-status.processing i {
            animation: spin 1s linear infinite;
        }
        
        @keyframes spin {
            from { transform: rotate(0deg); }
            to { transform: rotate(360deg); }
        }
        
        .notification.scanning {
            background: linear-gradient(135deg, #ff6f00, #ff9100);
        }
        
        .bet-btn {
            transition: all 0.3s ease;
        }
        
        .bet-btn:hover {
            transform: translateY(-2px);
            box-shadow: 0 4px 12px rgba(0,0,0,0.15);
        }
        
        .empty-state .empty-actions {
            display: flex;
            gap: 10px;
            margin-top: 15px;
            justify-content: center;
        }
        
        .empty-state .empty-actions button {
            min-width: 150px;
        }
    `;
    document.head.appendChild(style);
});