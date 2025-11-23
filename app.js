// Data Definitions
const PATH_TYPES = {
    VOIE_COMMUNALE: {
        id: 'voie_communale',
        title: 'Voie Communale',
        icon: '🏙️',
        description: "C'est une voie publique appartenant au domaine public de la commune. Elle est inaliénable et imprescriptible.",
        features: [
            "Appartient à la commune (Domaine Public)",
            "Entretien obligatoire par la commune",
            "Ouvert à la circulation générale",
            "Ne peut pas être vendue (sauf déclassement)"
        ]
    },
    CHEMIN_RURAL: {
        id: 'chemin_rural',
        title: 'Chemin Rural',
        icon: '🚜',
        description: "C'est un chemin appartenant au domaine privé de la commune, mais affecté à l'usage du public.",
        features: [
            "Appartient à la commune (Domaine Privé)",
            "Entretien non obligatoire (sauf si travaux déjà effectués)",
            "Ouvert au public",
            "Peut être vendu après enquête publique"
        ]
    },
    CHEMIN_EXPLOITATION: {
        id: 'chemin_exploitation',
        title: "Chemin d'Exploitation",
        icon: '🌾',
        description: "C'est une voie privée appartenant aux riverains, servant à l'exploitation de leurs fonds.",
        features: [
            "Propriété privée (souvent aux riverains)",
            "Entretien à la charge des propriétaires",
            "Usage réservé aux riverains (peut être interdit au public)",
            "Sert à la communication entre fonds"
        ]
    },
    UNCERTAIN: {
        id: 'uncertain',
        title: "Statut Incertain",
        icon: '❓',
        description: "Les éléments fournis ne permettent pas de trancher avec certitude. Il est recommandé de consulter le cadastre ou un notaire.",
        features: [
            "Vérifiez les actes de propriété",
            "Consultez le plan cadastral en mairie",
            "Renseignez-vous sur l'historique de l'entretien"
        ]
    }
};

// Decision Tree Logic
const DECISION_TREE = {
    start: {
        question: "À qui appartient le terrain sur lequel se trouve le chemin ?",
        options: [
            { label: "À la commune", next: 'commune_ownership' },
            { label: "À des propriétaires privés (riverains)", next: 'private_ownership' },
            { label: "Je ne sais pas", next: 'usage_check' }
        ]
    },
    commune_ownership: {
        question: "Le chemin a-t-il été classé comme 'Voie Communale' par délibération du conseil municipal ?",
        options: [
            { label: "Oui", result: 'VOIE_COMMUNALE' },
            { label: "Non / Je ne sais pas", next: 'commune_domain_check' }
        ]
    },
    commune_domain_check: {
        question: "Le chemin est-il affecté à l'usage du public (utilisé par tous) ?",
        options: [
            { label: "Oui, usage public avéré", result: 'CHEMIN_RURAL' },
            { label: "Non, usage restreint", next: 'maintenance_check' }
        ]
    },
    private_ownership: {
        question: "Le chemin sert-il principalement à desservir des champs, bois ou terrains privés ?",
        options: [
            { label: "Oui", result: 'CHEMIN_EXPLOITATION' },
            { label: "Non, c'est une voie de passage générale", next: 'usage_check' }
        ]
    },
    usage_check: {
        question: "Qui entretient ce chemin ?",
        options: [
            { label: "La commune", result: 'VOIE_COMMUNALE' }, // Simplification for heuristic
            { label: "Les riverains / Personne", result: 'CHEMIN_EXPLOITATION' }
        ]
    },
    maintenance_check: {
        question: "La commune entretient-elle régulièrement ce chemin ?",
        options: [
            { label: "Oui", result: 'VOIE_COMMUNALE' },
            { label: "Non", result: 'CHEMIN_RURAL' }
        ]
    }
};

// State Management
let currentStep = 'start';
let history = [];

// DOM Elements
const views = {
    home: document.getElementById('home-view'),
    wizard: document.getElementById('wizard-view'),
    result: document.getElementById('result-view'),
    comparison: document.getElementById('comparison-view'),
    map: document.getElementById('map-view')
};

const buttons = {
    startWizard: document.getElementById('start-wizard-btn'),
    viewComparison: document.getElementById('view-comparison-btn'),
    viewMap: document.getElementById('view-map-btn'), // Need to add this to HTML
    wizardBack: document.getElementById('wizard-back-btn'),
    comparisonBack: document.getElementById('comparison-back-btn'),
    mapBack: document.getElementById('map-back-btn'),
    restart: document.getElementById('restart-btn')
};

const wizardElements = {
    container: document.getElementById('question-container'),
    progress: document.getElementById('progress-fill')
};

const resultElements = {
    title: document.getElementById('result-title'),
    description: document.getElementById('result-description'),
    icon: document.getElementById('result-icon'),
    features: document.getElementById('result-features')
};

// Navigation Functions
function switchView(viewName) {
    Object.values(views).forEach(el => {
        el.classList.add('hidden');
        el.classList.remove('active');
    });

    // Small timeout to allow display:none to apply before opacity transition
    setTimeout(() => {
        views[viewName].classList.remove('hidden');
        // Force reflow
        void views[viewName].offsetWidth;
        views[viewName].classList.add('active');

        // Initialize map if switching to map view
        if (viewName === 'map' && typeof initMap === 'function') {
            // Leaflet needs the container to be visible to calculate size correctly
            setTimeout(() => {
                initMap();
                if (map) map.invalidateSize();
            }, 100);
        }
    }, 50);
}

// Wizard Logic
function renderStep(stepId) {
    const stepData = DECISION_TREE[stepId];
    if (!stepData) return;

    // Update Progress (Simple heuristic: deeper in tree = more progress)
    const progress = Math.min((history.length / 4) * 100, 100);
    wizardElements.progress.style.width = `${progress}%`;

    // Clear container
    wizardElements.container.innerHTML = '';

    // Create Question
    const questionEl = document.createElement('h3');
    questionEl.textContent = stepData.question;
    wizardElements.container.appendChild(questionEl);

    // Create Options Grid
    const gridEl = document.createElement('div');
    gridEl.className = 'options-grid';

    stepData.options.forEach(option => {
        const card = document.createElement('div');
        card.className = 'option-card';

        const title = document.createElement('h4');
        title.textContent = option.label;
        card.appendChild(title);

        card.addEventListener('click', () => handleOptionClick(option));
        gridEl.appendChild(card);
    });

    wizardElements.container.appendChild(gridEl);
}

function handleOptionClick(option) {
    if (option.result) {
        showResult(option.result);
    } else if (option.next) {
        history.push(currentStep);
        currentStep = option.next;
        renderStep(currentStep);
    }
}

function showResult(resultId) {
    const data = PATH_TYPES[resultId] || PATH_TYPES.UNCERTAIN;

    resultElements.title.textContent = data.title;
    resultElements.description.textContent = data.description;
    resultElements.icon.textContent = data.icon;

    resultElements.features.innerHTML = '';
    data.features.forEach(feature => {
        const li = document.createElement('li');
        li.textContent = feature;
        resultElements.features.appendChild(li);
    });

    switchView('result');
}

function resetWizard() {
    currentStep = 'start';
    history = [];
    renderStep('start');
    switchView('wizard');
}

// Event Listeners
buttons.startWizard.addEventListener('click', () => {
    resetWizard();
});

buttons.viewComparison.addEventListener('click', () => {
    switchView('comparison');
});

// Check if button exists before adding listener (it might not be in DOM yet if I missed it in HTML update)
if (document.getElementById('view-map-btn')) {
    document.getElementById('view-map-btn').addEventListener('click', () => {
        switchView('map');
    });
}

buttons.wizardBack.addEventListener('click', () => {
    if (history.length > 0) {
        currentStep = history.pop();
        renderStep(currentStep);
    } else {
        switchView('home');
    }
});

buttons.comparisonBack.addEventListener('click', () => {
    switchView('home');
});

if (buttons.mapBack) {
    buttons.mapBack.addEventListener('click', () => {
        switchView('home');
    });
}

buttons.restart.addEventListener('click', () => {
    switchView('home');
});

// Initialize
renderStep('start');
