import React, { useState, useEffect, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import { GoogleGenAI } from "@google/genai";
import {
    Zap, Upload, SlidersHorizontal, Flag, Swords,
    ScanEye, Loader2, ImageIcon, Plus, X, Trophy,
    RefreshCcw, AlertCircle, Download, FileJson, Save,
    Calendar, MapPin, Cloud, Thermometer, Crown, Sparkles, Droplets,
    ThumbsUp
} from 'lucide-react';

// --- Types ---
type Tab = 'prediction' | 'simulation' | 'battle' | 'result';

interface Player {
    carNumber: number;
    name: string;
    handicap: number;
    trialTime: string;
    startEval: string;
    isFlying: boolean;
}

interface RaceMetadata {
    date: string;
    venue: string;
    raceNumber: string;
    weather: string;
    temperature: string;
    trackTemperature: string;
    trackCondition: string; // Added: '良' | '湿' | '斑'
}

interface ImageFile {
    file: File;
    previewUrl: string;
    base64: string;
    type: 'race-card' | 'odds' | 'result';
}

type ModelType = 'learning' | 'basic' | 'favorite' | 'hole' | 'time_deviation' | 'flow' | 'handicap' | 'start_dash';

interface ModelStat {
    name: string;
    description: string;
    totalRaces: number;
    wins: number;
    totalInvested: number;
    totalReturn: number;
    recoveryRate: number;
    learningContext?: string;
}

interface RaceHistory {
    id: string;
    timestamp: string;
    metadata: RaceMetadata;
    result: string; // "1-2-3"
    dividend: number;
    predictions: Record<ModelType, string[]>; // Each model's points
}

interface BattleResult {
    simulation: {
        logs: { lap: number; content: string }[];
        winner: number;
        comment: string;
    };
    predictions: Record<ModelType, {
        points: string[];
        logic: string;
        confidence: number;
    }>;
}

// --- Initial Data ---
const initialModelStats: Record<ModelType, ModelStat> = {
    learning: { name: '学習AI', description: '自己修正型', totalRaces: 0, wins: 0, totalInvested: 0, totalReturn: 0, recoveryRate: 0, learningContext: '初期状態: まだレース経験がありません。' },
    basic: { name: '基本AI', description: 'バランス重視', totalRaces: 0, wins: 0, totalInvested: 0, totalReturn: 0, recoveryRate: 0 },
    favorite: { name: '本命AI', description: '堅実・的中率', totalRaces: 0, wins: 0, totalInvested: 0, totalReturn: 0, recoveryRate: 0 },
    hole: { name: '穴狙いAI', description: '高配当狙い', totalRaces: 0, wins: 0, totalInvested: 0, totalReturn: 0, recoveryRate: 0 },
    time_deviation: { name: '試走偏差AI', description: 'データ絶対主義', totalRaces: 0, wins: 0, totalInvested: 0, totalReturn: 0, recoveryRate: 0 },
    flow: { name: '展開重視AI', description: '道中の捌き', totalRaces: 0, wins: 0, totalInvested: 0, totalReturn: 0, recoveryRate: 0 },
    handicap: { name: 'ハンデ理論AI', description: 'ハンデ差計算', totalRaces: 0, wins: 0, totalInvested: 0, totalReturn: 0, recoveryRate: 0 },
    start_dash: { name: 'S速攻展開AI', description: 'S力・逃げ', totalRaces: 0, wins: 0, totalInvested: 0, totalReturn: 0, recoveryRate: 0 }
};

const initialPlayers: Player[] = Array.from({ length: 8 }, (_, i) => ({
    carNumber: i + 1,
    name: '',
    handicap: 0,
    trialTime: '',
    startEval: '並',
    isFlying: false
}));

const initialRaceMetadata: RaceMetadata = {
    date: new Date().toISOString().split('T')[0],
    venue: '川口',
    raceNumber: '1',
    weather: '晴',
    temperature: '20',
    trackTemperature: '25',
    trackCondition: '良'
};

const STORAGE_KEY = 'autorace_ai_v5_data';

const App = () => {
    const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });

    // --- State ---
    const [activeTab, setActiveTab] = useState<Tab>('prediction');
    const [manualPlayers, setManualPlayers] = useState<Player[]>(initialPlayers);
    const [raceMetadata, setRaceMetadata] = useState<RaceMetadata>(initialRaceMetadata);
    const [raceCardImages, setRaceCardImages] = useState<ImageFile[]>([]);
    const [oddsImages, setOddsImages] = useState<ImageFile[]>([]);
    const [resultImages, setResultImages] = useState<ImageFile[]>([]);
    
    // UI State
    const [isLoading, setIsLoading] = useState(false);
    const [isScanning, setIsScanning] = useState(false);
    const [isBattleLoading, setIsBattleLoading] = useState(false);
    const [isResultAnalyzing, setIsResultAnalyzing] = useState(false);
    const [battleResult, setBattleResult] = useState<BattleResult | null>(null);
    const [modelStats, setModelStats] = useState<Record<ModelType, ModelStat>>(initialModelStats);
    const [raceHistory, setRaceHistory] = useState<RaceHistory[]>([]);
    const [showSaveMessage, setShowSaveMessage] = useState(false);

    // Manual Result Input State
    const [manualResult, setManualResult] = useState({
        first: '', second: '', third: '', dividend: ''
    });

    // --- Persistence & Lifecycle ---
    useEffect(() => {
        const savedData = localStorage.getItem(STORAGE_KEY);
        if (savedData) {
            try {
                const parsed = JSON.parse(savedData);
                // Merge stats
                if (parsed.modelStats) setModelStats({ ...initialModelStats, ...parsed.modelStats });
                if (parsed.battleResult) setBattleResult(parsed.battleResult);
                if (parsed.manualPlayers) setManualPlayers(parsed.manualPlayers);
                // Merge metadata to include trackCondition if missing
                if (parsed.raceMetadata) setRaceMetadata({ ...initialRaceMetadata, ...parsed.raceMetadata });
                if (parsed.raceHistory) setRaceHistory(parsed.raceHistory);
            } catch (e) {
                console.error("Failed to load saved data", e);
            }
        }
    }, []);

    useEffect(() => {
        const dataToSave = {
            modelStats,
            battleResult,
            manualPlayers,
            raceMetadata,
            raceHistory
        };
        localStorage.setItem(STORAGE_KEY, JSON.stringify(dataToSave));
    }, [modelStats, battleResult, manualPlayers, raceMetadata, raceHistory]);

    // --- Helpers ---
    const compressImage = (file: File): Promise<string> => {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.readAsDataURL(file);
            reader.onload = (e) => {
                const img = new Image();
                img.onload = () => {
                    const canvas = document.createElement('canvas');
                    let width = img.width;
                    let height = img.height;
                    const MAX_WIDTH = 1024;
                    const MAX_HEIGHT = 1024;

                    if (width > height) {
                        if (width > MAX_WIDTH) {
                            height *= MAX_WIDTH / width;
                            width = MAX_WIDTH;
                        }
                    } else {
                        if (height > MAX_HEIGHT) {
                            width *= MAX_HEIGHT / height;
                            height = MAX_HEIGHT;
                        }
                    }
                    canvas.width = width;
                    canvas.height = height;
                    const ctx = canvas.getContext('2d');
                    ctx?.drawImage(img, 0, 0, width, height);
                    resolve(canvas.toDataURL('image/jpeg', 0.8));
                };
                img.onerror = reject;
                img.src = e.target?.result as string;
            };
            reader.onerror = reject;
        });
    };

    const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>, type: ImageFile['type']) => {
        if (e.target.files && e.target.files.length > 0) {
            const files = Array.from(e.target.files) as File[];
            const newImages: ImageFile[] = [];
            for (const file of files) {
                try {
                    const base64 = await compressImage(file);
                    newImages.push({
                        file,
                        previewUrl: base64,
                        base64,
                        type
                    });
                } catch (err) {
                    console.error("Image processing error", err);
                }
            }
            if (type === 'race-card') setRaceCardImages(prev => [...prev, ...newImages]);
            else if (type === 'odds') setOddsImages(prev => [...prev, ...newImages]);
            else if (type === 'result') setResultImages(prev => [...prev, ...newImages]);
        }
    };

    const removeImage = (index: number, type: ImageFile['type']) => {
        if (type === 'race-card') {
            const newImages = [...raceCardImages];
            newImages.splice(index, 1);
            setRaceCardImages(newImages);
        } else if (type === 'odds') {
            const newImages = [...oddsImages];
            newImages.splice(index, 1);
            setOddsImages(newImages);
        } else if (type === 'result') {
            const newImages = [...resultImages];
            newImages.splice(index, 1);
            setResultImages(newImages);
        }
    };

    const handlePlayerChange = (index: number, field: keyof Player, value: any) => {
        const newPlayers = [...manualPlayers];
        (newPlayers[index] as any)[field] = value;
        setManualPlayers(newPlayers);
    };

    const handleMetadataChange = (field: keyof RaceMetadata, value: string) => {
        setRaceMetadata(prev => ({ ...prev, [field]: value }));
    };

    const handleExportData = () => {
        const data = {
            version: "3.5",
            timestamp: new Date().toISOString(),
            modelStats,
            battleResult,
            manualPlayers,
            raceMetadata,
            raceHistory
        };
        const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `autorace_ai_data_${new Date().toISOString().slice(0, 10)}.json`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
    };

    const handleImportData = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;

        const reader = new FileReader();
        reader.onload = (event) => {
            try {
                const json = JSON.parse(event.target?.result as string);
                if (json.modelStats) setModelStats({ ...initialModelStats, ...json.modelStats });
                if (json.battleResult) setBattleResult(json.battleResult);
                if (json.manualPlayers) setManualPlayers(json.manualPlayers);
                if (json.raceMetadata) setRaceMetadata({ ...initialRaceMetadata, ...json.raceMetadata });
                if (json.raceHistory) setRaceHistory(json.raceHistory);
                alert("データを復元しました。");
                setShowSaveMessage(true);
                setTimeout(() => setShowSaveMessage(false), 3000);
            } catch (err) {
                alert("データの読み込みに失敗しました。ファイル形式を確認してください。");
            }
        };
        reader.readAsText(file);
        e.target.value = '';
    };

    // --- "God of Prediction" Logic ---
    const getGodRecommendation = () => {
        if (raceHistory.length === 0) return null;

        const currentTemp = parseFloat(raceMetadata.temperature) || 20;
        
        // 1. Filter by Venue
        const venueHistory = raceHistory.filter(h => h.metadata.venue === raceMetadata.venue);
        
        // 2. Filter by Weather
        const weatherHistory = raceHistory.filter(h => h.metadata.weather === raceMetadata.weather);
        
        // 3. Filter by Temperature (within 5 degrees)
        const tempHistory = raceHistory.filter(h => {
             const hTemp = parseFloat(h.metadata.temperature);
             return !isNaN(hTemp) && Math.abs(hTemp - currentTemp) <= 5;
        });

        // 4. Filter by Track Condition (New)
        const conditionHistory = raceHistory.filter(h => (h.metadata.trackCondition || '良') === raceMetadata.trackCondition);

        const calculateBestModel = (logs: RaceHistory[]) => {
            if (logs.length === 0) return null;
            const scores: Record<string, { invest: number, return: number }> = {};
            
            logs.forEach(log => {
                const investment = 600; // 6 points * 100 yen
                Object.keys(log.predictions).forEach(key => {
                     const mKey = key as ModelType;
                     if (!scores[mKey]) scores[mKey] = { invest: 0, return: 0 };
                     scores[mKey].invest += investment;
                     
                     const points = log.predictions[mKey];
                     const hitCount = points.filter(p => p === log.result).length;
                     if (hitCount > 0) {
                         scores[mKey].return += log.dividend * hitCount;
                     }
                });
            });

            let bestModel: ModelType | null = null;
            let bestRate = -1;

            Object.entries(scores).forEach(([key, val]) => {
                const rate = val.invest > 0 ? (val.return / val.invest) * 100 : 0;
                if (rate > bestRate) {
                    bestRate = rate;
                    bestModel = key as ModelType;
                }
            });

            return bestModel ? { model: bestModel, rate: Math.round(bestRate), count: logs.length } : null;
        };

        const bestVenue = calculateBestModel(venueHistory);
        const bestWeather = calculateBestModel(weatherHistory);
        const bestTemp = calculateBestModel(tempHistory);
        const bestCondition = calculateBestModel(conditionHistory);

        // God's Ultimate Choice Logic
        // Priority: Condition > Venue > Weather > Temp
        let godChoice = null;
        let reason = "";

        if (bestCondition && bestCondition.rate > 100) {
            godChoice = bestCondition;
            reason = `${raceMetadata.trackCondition}走路での実績重視`;
        } else if (bestVenue && bestVenue.rate > 100) {
            godChoice = bestVenue;
            reason = `${raceMetadata.venue}との相性重視`;
        } else if (bestWeather && bestWeather.rate > 100) {
            godChoice = bestWeather;
            reason = `${raceMetadata.weather}天候下での強さ重視`;
        } else {
            // Fallback: Pick highest rate among available, even if not > 100, purely based on relative strength
            const all = [bestCondition, bestVenue, bestWeather, bestTemp].filter(x => x !== null);
            if (all.length > 0) {
                godChoice = all.reduce((prev, current) => (prev.rate > current.rate) ? prev : current);
                reason = "総合的な回収率最優秀";
            }
        }

        return { bestVenue, bestWeather, bestTemp, bestCondition, godChoice, reason };
    };


    // --- AI Logic ---
    const handleScanFromImage = async () => {
        if (raceCardImages.length === 0) {
            alert('出走表画像をアップロードしてください');
            return;
        }
        setIsScanning(true);
        try {
            const parts = raceCardImages.map(img => ({
                inlineData: { data: img.base64.split(',')[1], mimeType: 'image/jpeg' }
            }));
            const prompt = `
            画像からオートレースの選手データを読み取ってください。
            8車分の情報を以下のJSON形式で出力してください。
            ハンデは数値、試走タイムは文字列（例 "3.30"）、F（フライング）持ちかどうかをbooleanで。
            スタート評価は画像になければ"並"としてください。
            
            JSON Schema:
            {
                "players": [
                    { "carNumber": 1, "name": "選手名", "handicap": 0, "trialTime": "3.30", "isFlying": false }
                ]
            }
            `;
            const response = await ai.models.generateContent({
                model: 'gemini-2.5-flash-image',
                contents: { parts: [...parts, { text: prompt }] },
                config: { responseMimeType: 'application/json' }
            });
            if (response.text) {
                const data = JSON.parse(response.text);
                if (data.players && Array.isArray(data.players)) {
                    const newPlayers = [...manualPlayers];
                    data.players.forEach((p: any) => {
                        const idx = newPlayers.findIndex(np => np.carNumber === p.carNumber);
                        if (idx !== -1) {
                            newPlayers[idx] = { ...newPlayers[idx], ...p, startEval: '並' };
                        }
                    });
                    setManualPlayers(newPlayers);
                    setActiveTab('simulation');
                }
            }
        } catch (e) {
            console.error(e);
            alert('画像の読み取りに失敗しました');
        } finally {
            setIsScanning(false);
        }
    };

    const runBattle = async () => {
        if (manualPlayers.every(p => !p.name) && raceCardImages.length === 0) {
            alert('選手データまたは出走表画像が必要です。');
            return;
        }

        setIsBattleLoading(true);
        setBattleResult(null);
        setActiveTab('battle');

        try {
            const parts: any[] = [];
            
            if (raceCardImages.length > 0) {
                raceCardImages.forEach(img => {
                    parts.push({ inlineData: { data: img.base64.split(',')[1], mimeType: 'image/jpeg' } });
                });
            }
            if (oddsImages.length > 0) {
                oddsImages.forEach(img => {
                    parts.push({ inlineData: { data: img.base64.split(',')[1], mimeType: 'image/jpeg' } });
                });
            }

            const playerText = manualPlayers.map(p => 
                `${p.carNumber}号車: ${p.name || '名無し'} (H:${p.handicap}, T:${p.trialTime}, S:${p.startEval}, F:${p.isFlying ? '有' : '無'})`
            ).join('\n');

            const raceContext = `
            【レース環境情報】
            開催日: ${raceMetadata.date}
            開催場: ${raceMetadata.venue}
            レース番号: ${raceMetadata.raceNumber}R
            天候: ${raceMetadata.weather}
            気温: ${raceMetadata.temperature}℃
            路面温度: ${raceMetadata.trackTemperature}℃
            路面状態: ${raceMetadata.trackCondition}
            ※路面状態（良・湿・斑）は非常に重要です。湿・斑の場合は雨巧者や重ハンデの選手が不利になる場合があることを強く考慮してください。
            `;

            const learningContext = modelStats.learning.learningContext || "まだ学習データがありません。";

            const prompt = `
            オートレースのレースシミュレーションと、異なる8つのAIモデルによる予想バトルを行います。
            
            ${raceContext}

            【選手データ】
            ${playerText}

            【画像情報について】
            画像がある場合は画像内の情報を最優先してください。必ず8車分の情報を考慮してください。
            オッズ画像がある場合は、ファンの支持率として予想に反映してください。

            【タスク1: レース実況シミュレーション】
            6周回（または8周回）のレース展開を実況風に生成してください。天候の影響（走路状況）も描写に含めてください。

            【タスク2: 8つのモデルによる予想】
            以下の8つのモデルになりきって、それぞれの「推奨買い目（3連単）」を**100円ずつ計6点（合計600円分）**提示してください。
            買い目は "1-2-3" のような形式の文字列配列（サイズ6）にしてください。

            1. **学習AI (Learning)**: 過去の経験から学習し自己修正するAI。
               [現在の学習記憶]: ${learningContext}
               この記憶と今回のレース環境（天候・気温等）を照らし合わせて予想してください。

            2. **基本AI (Basic)**: 試走タイム、ハンデ、枠順をバランスよく考慮する標準的なAI。

            3. **本命AI (Favorite)**: 的中率を最優先。試走タイムが良く、展開有利な選手を軸にする堅実AI。

            4. **穴狙いAI (Hole)**: 高配当狙い。雨などの悪条件や、人気の盲点を突きます。

            5. **試走偏差AI (Time_Deviation)**: 感情を排し、数値データを絶対視するAI。

            6. **展開重視AI (Flow)**: 位置取りや道中の捌き（さばき）を重視するAI。

            7. **ハンデ理論AI (Handicap)**: ハンデの重みを重視するAI。軽ハンデの逃げ残りや、重ハンデの追いつき可能性をシビアに計算します。

            8. **S速攻展開AI (Start_Dash)**: スタート力（S力）と第1コーナーまでの速攻を最重視するAI。試走タイムが悪くてもスタートが良い選手を高く評価します。

            JSON形式で出力してください。

            Schema:
            {
                "simulation": {
                    "logs": [
                        {"lap": 0, "content": "実況テキスト..."},
                        ...
                    ],
                    "winner": 1,
                    "comment": "レース総評"
                },
                "predictions": {
                    "learning": { "points": ["1-2-3", ...], "logic": "...", "confidence": 80 },
                    "basic": { "points": ["...", ...], "logic": "...", "confidence": 70 },
                    "favorite": { "points": ["...", ...], "logic": "...", "confidence": 90 },
                    "hole": { "points": ["...", ...], "logic": "...", "confidence": 40 },
                    "time_deviation": { "points": ["...", ...], "logic": "...", "confidence": 85 },
                    "flow": { "points": ["...", ...], "logic": "...", "confidence": 75 },
                    "handicap": { "points": ["...", ...], "logic": "...", "confidence": 75 },
                    "start_dash": { "points": ["...", ...], "logic": "...", "confidence": 75 }
                }
            }
            `;
            
            parts.push({ text: prompt });

            const response = await ai.models.generateContent({
                model: 'gemini-3-pro-preview',
                contents: { parts },
                config: {
                    responseMimeType: 'application/json'
                }
            });

            if (response.text) {
                const data = JSON.parse(response.text);
                setBattleResult(data);
            }
        } catch (error) {
            console.error("Battle simulation failed", error);
            alert("バトルシミュレーションに失敗しました。");
        } finally {
            setIsBattleLoading(false);
        }
    };

    const runAnalysis = async () => {
        await runBattle();
    };

    // 共通の結果反映ロジック
    const processRaceResult = async (ranking: number[], dividend: number) => {
        if (!battleResult) return;

        const actualResultStr = `${ranking[0]}-${ranking[1]}-${ranking[2]}`;
        const newStats = { ...modelStats };
        const investmentPerModel = 600;

        // Save History
        const predictionsForHistory: Record<string, string[]> = {};
        Object.keys(battleResult.predictions).forEach(key => {
            predictionsForHistory[key] = battleResult.predictions[key as ModelType].points;
        });

        const newHistoryLog: RaceHistory = {
            id: Date.now().toString(),
            timestamp: new Date().toISOString(),
            metadata: { ...raceMetadata },
            result: actualResultStr,
            dividend: dividend,
            predictions: predictionsForHistory as Record<ModelType, string[]>
        };
        
        const updatedHistory = [...raceHistory, newHistoryLog];
        setRaceHistory(updatedHistory);

        // 各モデルの成績更新
        Object.keys(newStats).forEach((key) => {
            const k = key as ModelType;
            const prediction = battleResult.predictions[k];
            if (prediction) {
                const hitCount = prediction.points.filter(p => p === actualResultStr).length;
                newStats[k].totalRaces += 1;
                newStats[k].totalInvested += investmentPerModel;
                if (hitCount > 0) {
                    newStats[k].wins += 1;
                    newStats[k].totalReturn += dividend * hitCount;
                }
                newStats[k].recoveryRate = Math.round((newStats[k].totalReturn / newStats[k].totalInvested) * 100);
            }
        });

        // 学習AIの振り返り
        const learningPred = battleResult.predictions['learning'];
        const hitLearning = learningPred.points.includes(actualResultStr);
        
        const reflectionPrompt = `
        あなたは「学習AI」です。
        【レース環境】: ${raceMetadata.date} ${raceMetadata.venue} ${raceMetadata.raceNumber}R 天候:${raceMetadata.weather} 気温:${raceMetadata.temperature}℃ 路面:${raceMetadata.trackTemperature}℃ 路面状態:${raceMetadata.trackCondition}
        【今回の予想】: ${learningPred.points.join(', ')} (ロジック: ${learningPred.logic})
        【実際の結果】: ${actualResultStr}
        【結果】: ${hitLearning ? "的中" : "不的中"}

        このレース環境と結果を踏まえて、次回の予想精度を上げるための「教訓」を50文字以内で簡潔に作成してください。
        特に天候や路面温度、路面状態が結果にどう影響したかを含めて分析してください。
        `;
        
        const reflectionRes = await ai.models.generateContent({
            model: 'gemini-3-flash-preview',
            contents: reflectionPrompt
        });
        
        const lesson = reflectionRes.text?.trim() || "特になし";
        newStats.learning.learningContext = `前回教訓(${raceMetadata.date} ${raceMetadata.venue}): ${lesson} (累積的中率: ${Math.round((newStats.learning.wins / newStats.learning.totalRaces)*100)}%)`;

        setModelStats(newStats);
        alert(`判定完了！\n結果: ${actualResultStr}\n配当: ${dividend}円\n\n学習AIは教訓を得ました:\n「${lesson}」`);
    };

    // 画像から結果分析
    const analyzeResultAndReflect = async () => {
        if (resultImages.length === 0) {
            alert("結果画像をアップロードしてください。");
            return;
        }
        if (!battleResult) {
            alert("比較対象のバトル予想がありません。");
            return;
        }

        setIsResultAnalyzing(true);
        try {
            const parts: any[] = [];
             resultImages.forEach(img => {
                parts.push({ inlineData: { data: img.base64.split(',')[1], mimeType: 'image/jpeg' } });
            });

            const prompt = `
            このオートレースの結果画像から、以下の情報を読み取ってください。
            1. 1着、2着、3着の車番
            2. 3連単の配当金（円）

            JSON形式で出力してください。

            Schema:
            {
                "ranking": [1, 2, 3], 
                "trifectaDividend": 12500
            }
            `;
            parts.push({ text: prompt });

            const response = await ai.models.generateContent({
                model: 'gemini-2.5-flash-image',
                contents: { parts },
                config: { responseMimeType: 'application/json' }
            });

            if (response.text) {
                const resultData = JSON.parse(response.text);
                if (resultData && resultData.ranking && resultData.ranking.length === 3) {
                    await processRaceResult(resultData.ranking, resultData.trifectaDividend || 0);
                } else {
                    alert("結果情報を読み取れませんでした。");
                }
            }
        } catch (e) {
            console.error(e);
            alert("結果分析に失敗しました。");
        } finally {
            setIsResultAnalyzing(false);
        }
    };

    // 手動入力から結果反映
    const handleManualResultReflection = async () => {
        if (!manualResult.first || !manualResult.second || !manualResult.third || !manualResult.dividend) {
            alert("着順と配当金をすべて入力してください。");
            return;
        }
        if (!battleResult) {
            alert("比較対象のバトル予想がありません。");
            return;
        }
        
        setIsResultAnalyzing(true);
        try {
            const ranking = [
                parseInt(manualResult.first),
                parseInt(manualResult.second),
                parseInt(manualResult.third)
            ];
            const dividend = parseInt(manualResult.dividend);
            
            if (ranking.some(isNaN) || isNaN(dividend)) {
                alert("数値で入力してください。");
                return;
            }

            await processRaceResult(ranking, dividend);
        } catch (e) {
            console.error(e);
            alert("手動反映に失敗しました。");
        } finally {
            setIsResultAnalyzing(false);
        }
    };

    const resetStats = () => {
        if(confirm("全ての戦績データをリセットしますか？")) {
             setModelStats(initialModelStats);
             setRaceHistory([]);
        }
    };

    // --- Components ---
    const TabButton = ({ id, label, icon: Icon }: { id: Tab, label: string, icon: any }) => (
        <button
            onClick={() => setActiveTab(id)}
            className={`flex flex-col items-center justify-center p-2 w-full transition-colors duration-200 ${
                activeTab === id 
                ? 'text-blue-400 border-t-2 border-blue-400 bg-gray-800' 
                : 'text-gray-400 hover:text-gray-200 hover:bg-gray-800'
            }`}
        >
            <Icon size={20} className="mb-1" />
            <span className="text-[10px] font-medium">{label}</span>
        </button>
    );

    const ImageUploader = ({ type, label, images }: { type: ImageFile['type'], label: string, images: ImageFile[] }) => (
        <div className="mb-4">
            <h3 className="text-sm font-semibold text-gray-300 mb-2 flex items-center gap-2">
                <ImageIcon size={16} />
                {label}
            </h3>
            <div className="flex flex-wrap gap-2">
                {images.map((img, idx) => (
                    <div key={idx} className="relative w-20 h-20 rounded overflow-hidden border border-gray-600 group">
                        <img src={img.previewUrl} alt="preview" className="w-full h-full object-cover" />
                        <button 
                            onClick={() => removeImage(idx, type)}
                            className="absolute top-0 right-0 bg-black/50 p-1 text-white hover:bg-red-500/80 transition-colors"
                        >
                            <X size={12} />
                        </button>
                    </div>
                ))}
                <label className="w-20 h-20 flex flex-col items-center justify-center border-2 border-dashed border-gray-600 rounded cursor-pointer hover:border-blue-400 hover:bg-gray-800 transition-colors">
                    <Plus size={20} className="text-gray-400" />
                    <span className="text-[10px] text-gray-400 mt-1">追加</span>
                    <input 
                        type="file" 
                        accept="image/*" 
                        multiple 
                        onChange={(e) => handleImageUpload(e, type)} 
                        className="hidden" 
                    />
                </label>
            </div>
        </div>
    );

    // --- Tab Content Renderers ---

    const renderPredictionTab = () => (
        <div className="space-y-6 animate-in fade-in duration-300">
            <div className="bg-gray-900/50 p-4 rounded-lg border border-gray-700">
                <h2 className="text-lg font-bold text-white mb-4 flex items-center gap-2">
                    <Upload className="text-blue-400" />
                    資料のアップロード
                </h2>
                <ImageUploader type="race-card" label="出走表・番組表" images={raceCardImages} />
                <ImageUploader type="odds" label="オッズ表" images={oddsImages} />
                
                {raceCardImages.length > 0 && (
                     <div className="mb-4 bg-gray-800/50 p-3 rounded border border-gray-700">
                        <p className="text-xs text-gray-300 mb-2">※出走表画像をアップロード済み</p>
                        <button 
                            onClick={handleScanFromImage}
                            disabled={isScanning}
                            className="w-full bg-gray-700 hover:bg-gray-600 text-white text-xs py-2 px-3 rounded flex items-center justify-center gap-2 transition-colors"
                        >
                            {isScanning ? <Loader2 size={14} className="animate-spin"/> : <ScanEye size={14}/>}
                            画像を読み取ってデータ入力画面へ反映
                        </button>
                     </div>
                )}

                <div className="mt-6 pt-4 border-t border-gray-700">
                    <button 
                        onClick={runAnalysis}
                        disabled={isLoading}
                        className="w-full bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white font-bold py-4 px-6 rounded-lg shadow-lg flex items-center justify-center gap-3 transition-all transform hover:scale-[1.01]"
                    >
                        {isLoading ? (
                            <>
                                <Loader2 className="animate-spin" />
                                分析中...
                            </>
                        ) : (
                            <>
                                <Zap className="fill-current" />
                                AI予想を開始する
                            </>
                        )}
                    </button>
                    <p className="text-center text-xs text-gray-500 mt-2">
                        ※Gemini 3 Proを使用
                    </p>
                </div>
            </div>
        </div>
    );

    const renderSimulationTab = () => (
        <div className="space-y-6 animate-in fade-in duration-300">
            <div className="bg-gray-900/50 p-4 rounded-lg border border-gray-700">
                <div className="flex justify-between items-center mb-4">
                    <h2 className="text-lg font-bold text-white flex items-center gap-2">
                        <SlidersHorizontal className="text-green-400" />
                        レース情報・選手データ
                    </h2>
                    {raceCardImages.length > 0 && (
                        <button 
                            onClick={handleScanFromImage}
                            disabled={isScanning}
                            className="text-xs bg-gray-700 hover:bg-gray-600 text-white px-3 py-2 rounded flex items-center gap-2 transition-colors"
                        >
                            {isScanning ? <Loader2 size={14} className="animate-spin"/> : <ScanEye size={14}/>}
                            画像から再読取
                        </button>
                    )}
                </div>

                {/* Race Metadata Inputs */}
                <div className="bg-gray-800 p-3 rounded border border-gray-700 mb-6">
                    <h3 className="text-xs font-bold text-gray-400 mb-3 flex items-center gap-1">
                        <Flag size={12}/> レース環境
                    </h3>
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                         <div>
                            <label className="text-[10px] text-gray-400 block mb-1 flex items-center gap-1"><Calendar size={10}/> 開催日</label>
                            <input type="date" value={raceMetadata.date} onChange={(e) => handleMetadataChange('date', e.target.value)} 
                                className="w-full bg-gray-900 border border-gray-600 rounded px-2 py-1 text-xs text-white" />
                         </div>
                         <div>
                            <label className="text-[10px] text-gray-400 block mb-1 flex items-center gap-1"><MapPin size={10}/> 開催場</label>
                             <select value={raceMetadata.venue} onChange={(e) => handleMetadataChange('venue', e.target.value)} 
                                className="w-full bg-gray-900 border border-gray-600 rounded px-2 py-1 text-xs text-white">
                                <option value="川口">川口</option>
                                <option value="伊勢崎">伊勢崎</option>
                                <option value="浜松">浜松</option>
                                <option value="山陽">山陽</option>
                                <option value="飯塚">飯塚</option>
                             </select>
                         </div>
                         <div>
                            <label className="text-[10px] text-gray-400 block mb-1">レース</label>
                            <select value={raceMetadata.raceNumber} onChange={(e) => handleMetadataChange('raceNumber', e.target.value)} 
                                className="w-full bg-gray-900 border border-gray-600 rounded px-2 py-1 text-xs text-white">
                                {[...Array(12)].map((_, i) => <option key={i+1} value={i+1}>{i+1}R</option>)}
                            </select>
                         </div>
                         <div>
                            <label className="text-[10px] text-gray-400 block mb-1 flex items-center gap-1"><Cloud size={10}/> 天候</label>
                             <select value={raceMetadata.weather} onChange={(e) => handleMetadataChange('weather', e.target.value)} 
                                className="w-full bg-gray-900 border border-gray-600 rounded px-2 py-1 text-xs text-white">
                                <option value="晴">晴</option>
                                <option value="曇">曇</option>
                                <option value="雨">雨</option>
                                <option value="雪">雪</option>
                                <option value="斑">斑</option>
                             </select>
                         </div>
                         <div>
                            <label className="text-[10px] text-gray-400 block mb-1 flex items-center gap-1"><Thermometer size={10}/> 気温 (℃)</label>
                            <input type="number" value={raceMetadata.temperature} onChange={(e) => handleMetadataChange('temperature', e.target.value)} 
                                className="w-full bg-gray-900 border border-gray-600 rounded px-2 py-1 text-xs text-white" placeholder="20" />
                         </div>
                         <div>
                            <label className="text-[10px] text-gray-400 block mb-1">路面温度 (℃)</label>
                            <input type="number" value={raceMetadata.trackTemperature} onChange={(e) => handleMetadataChange('trackTemperature', e.target.value)} 
                                className="w-full bg-gray-900 border border-gray-600 rounded px-2 py-1 text-xs text-white" placeholder="25" />
                         </div>
                         <div>
                            <label className="text-[10px] text-gray-400 block mb-1 flex items-center gap-1"><Droplets size={10}/> 路面状態</label>
                            <select value={raceMetadata.trackCondition} onChange={(e) => handleMetadataChange('trackCondition', e.target.value)} 
                                className="w-full bg-gray-900 border border-gray-600 rounded px-2 py-1 text-xs text-white">
                                <option value="良">良走路</option>
                                <option value="湿">湿走路</option>
                                <option value="斑">斑走路</option>
                             </select>
                         </div>
                    </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {manualPlayers.map((player, index) => (
                        <div key={player.carNumber} className="bg-gray-800 p-3 rounded border border-gray-700 relative">
                            <div className="absolute -left-1 -top-1 w-6 h-6 rounded-full bg-gray-700 text-white flex items-center justify-center text-xs font-bold border border-gray-600 shadow">
                                {player.carNumber}
                            </div>
                            <div className="grid grid-cols-12 gap-2 mt-2">
                                <div className="col-span-6">
                                    <label className="text-[10px] text-gray-400 block">選手名</label>
                                    <input 
                                        type="text" 
                                        value={player.name}
                                        onChange={(e) => handlePlayerChange(index, 'name', e.target.value)}
                                        className="w-full bg-gray-900 border border-gray-600 rounded px-2 py-1 text-sm text-white focus:border-blue-500 outline-none"
                                        placeholder="名前"
                                    />
                                </div>
                                <div className="col-span-3">
                                    <label className="text-[10px] text-gray-400 block">ハンデ</label>
                                    <input 
                                        type="number" 
                                        value={player.handicap}
                                        onChange={(e) => handlePlayerChange(index, 'handicap', e.target.value)}
                                        className="w-full bg-gray-900 border border-gray-600 rounded px-2 py-1 text-sm text-white focus:border-blue-500 outline-none"
                                        placeholder="0"
                                    />
                                </div>
                                <div className="col-span-3">
                                    <label className="text-[10px] text-gray-400 block">試走</label>
                                    <input 
                                        type="text" 
                                        value={player.trialTime}
                                        onChange={(e) => handlePlayerChange(index, 'trialTime', e.target.value)}
                                        className="w-full bg-gray-900 border border-gray-600 rounded px-2 py-1 text-sm text-white focus:border-blue-500 outline-none"
                                        placeholder="3.30"
                                    />
                                </div>
                            </div>
                            <div className="grid grid-cols-2 gap-2 mt-2">
                                <div>
                                    <label className="text-[10px] text-gray-400 block">S評価</label>
                                    <select
                                        value={player.startEval}
                                        onChange={(e) => handlePlayerChange(index, 'startEval', e.target.value)}
                                        className="w-full bg-gray-900 border border-gray-600 rounded px-2 py-1 text-xs text-white"
                                    >
                                        <option value="抜群">抜群</option>
                                        <option value="良い">良い</option>
                                        <option value="並">並</option>
                                        <option value="不安">不安</option>
                                    </select>
                                </div>
                                <div className="flex items-center mt-4">
                                    <label className="flex items-center gap-2 text-xs text-gray-300 cursor-pointer">
                                        <input 
                                            type="checkbox"
                                            checked={player.isFlying}
                                            onChange={(e) => handlePlayerChange(index, 'isFlying', e.target.checked)}
                                            className="form-checkbox h-4 w-4 text-blue-500 bg-gray-900 border-gray-600 rounded" 
                                        />
                                        F持ち
                                    </label>
                                </div>
                            </div>
                        </div>
                    ))}
                </div>
            </div>
        </div>
    );

    const renderBattleTab = () => {
        const godRecommendation = getGodRecommendation();

        return (
        <div className="space-y-6 animate-in fade-in duration-300">
             {/* Stats Display Grid - 8モデルに対応するためレイアウト調整 */}
             <div className="grid grid-cols-2 md:grid-cols-4 gap-2 mb-4">
                 {(Object.keys(modelStats) as ModelType[]).map(key => (
                     <div key={key} className={`p-2 rounded border text-center ${key === 'learning' ? 'bg-indigo-900/30 border-indigo-500' : 'bg-gray-800 border-gray-700'}`}>
                         <div className="text-[10px] text-gray-400 font-bold mb-1 truncate">{modelStats[key].name}</div>
                         <div className="flex justify-center items-end gap-1">
                             <span className={`text-lg font-bold ${modelStats[key].recoveryRate >= 100 ? 'text-red-400' : 'text-blue-400'}`}>
                                 {modelStats[key].recoveryRate}%
                             </span>
                             <span className="text-[10px] text-gray-500 mb-1">回収率</span>
                         </div>
                         <div className="text-[9px] text-gray-500 mt-1 truncate">
                            {modelStats[key].description}
                         </div>
                     </div>
                 ))}
             </div>

             {/* God's Oracle Section */}
             <div className="bg-gradient-to-r from-yellow-900/40 to-yellow-600/10 p-4 rounded-lg border border-yellow-600/30 text-center relative overflow-hidden mb-4">
                <div className="absolute top-0 right-0 p-2 opacity-20">
                    <Crown size={64} className="text-yellow-400" />
                </div>
                <h3 className="text-sm font-bold text-yellow-400 mb-3 flex items-center justify-center gap-2">
                    <Sparkles size={16} /> 予想の神の託宣
                </h3>
                {godRecommendation ? (
                    <div className="space-y-4">
                        {/* Ultimate Choice */}
                        <div className="bg-black/50 p-4 rounded border border-yellow-500/50 shadow-[0_0_15px_rgba(234,179,8,0.2)]">
                            <p className="text-xs text-yellow-200 mb-1">現在の条件下で最も推奨されるモデル</p>
                            {godRecommendation.godChoice ? (
                                <div className="flex flex-col items-center">
                                    <div className="flex items-center gap-2 mb-1">
                                        <ThumbsUp size={20} className="text-yellow-400" />
                                        <span className="text-xl font-black text-white">{modelStats[godRecommendation.godChoice.model].name}</span>
                                    </div>
                                    <p className="text-xs text-gray-300">
                                        {godRecommendation.reason} (直近成績: {godRecommendation.godChoice.rate}%)
                                    </p>
                                </div>
                            ) : (
                                <p className="text-sm text-gray-400">推奨データが不足しています</p>
                            )}
                        </div>

                        {/* Detailed Factors */}
                        <div className="grid grid-cols-2 md:grid-cols-4 gap-2 text-xs">
                            <div className="bg-black/30 p-2 rounded">
                                <span className="block text-gray-400 mb-1 flex items-center justify-center gap-1">
                                    <MapPin size={10} /> {raceMetadata.venue}巧者
                                </span>
                                {godRecommendation.bestVenue ? (
                                    <>
                                        <div className="font-bold text-yellow-200 text-sm">{modelStats[godRecommendation.bestVenue.model].name}</div>
                                        <div className="text-gray-500">回収率: {godRecommendation.bestVenue.rate}% ({godRecommendation.bestVenue.count}走)</div>
                                    </>
                                ) : <span className="text-gray-600">データ不足</span>}
                            </div>
                            <div className="bg-black/30 p-2 rounded">
                                <span className="block text-gray-400 mb-1 flex items-center justify-center gap-1">
                                    <Cloud size={10} /> {raceMetadata.weather}の鬼
                                </span>
                                {godRecommendation.bestWeather ? (
                                    <>
                                        <div className="font-bold text-blue-200 text-sm">{modelStats[godRecommendation.bestWeather.model].name}</div>
                                        <div className="text-gray-500">回収率: {godRecommendation.bestWeather.rate}% ({godRecommendation.bestWeather.count}走)</div>
                                    </>
                                ) : <span className="text-gray-600">データ不足</span>}
                            </div>
                            <div className="bg-black/30 p-2 rounded">
                                <span className="block text-gray-400 mb-1 flex items-center justify-center gap-1">
                                    <Thermometer size={10} /> {raceMetadata.temperature}℃前後の覇者
                                </span>
                                {godRecommendation.bestTemp ? (
                                    <>
                                        <div className="font-bold text-red-200 text-sm">{modelStats[godRecommendation.bestTemp.model].name}</div>
                                        <div className="text-gray-500">回収率: {godRecommendation.bestTemp.rate}% ({godRecommendation.bestTemp.count}走)</div>
                                    </>
                                ) : <span className="text-gray-600">データ不足</span>}
                            </div>
                            <div className="bg-black/30 p-2 rounded">
                                <span className="block text-gray-400 mb-1 flex items-center justify-center gap-1">
                                    <Droplets size={10} /> {raceMetadata.trackCondition}走路の神
                                </span>
                                {godRecommendation.bestCondition ? (
                                    <>
                                        <div className="font-bold text-green-200 text-sm">{modelStats[godRecommendation.bestCondition.model].name}</div>
                                        <div className="text-gray-500">回収率: {godRecommendation.bestCondition.rate}% ({godRecommendation.bestCondition.count}走)</div>
                                    </>
                                ) : <span className="text-gray-600">データ不足</span>}
                            </div>
                        </div>
                    </div>
                ) : (
                    <p className="text-xs text-gray-500 py-2">過去のレースデータがありません。レース結果を記録すると神が目覚めます。</p>
                )}
             </div>

             <div className="bg-gray-900/50 p-4 rounded-lg border border-gray-700 text-center mt-4">
                <h2 className="text-lg font-bold text-white mb-2 flex items-center justify-center gap-2">
                    <Swords className="text-red-500" />
                    AI予想バトル (8モデル)
                </h2>
                <div className="text-left mb-4 bg-gray-800 p-2 rounded border border-gray-700">
                     <p className="text-xs text-gray-400 mb-1">
                        <span className="text-blue-400 font-bold">{raceMetadata.venue} {raceMetadata.raceNumber}R</span> の予想を行います。
                    </p>
                    <p className="text-[10px] text-gray-500">
                        {raceMetadata.weather} / 気温{raceMetadata.temperature}℃ / 路面{raceMetadata.trackTemperature}℃ / <span className="font-bold text-yellow-200">{raceMetadata.trackCondition}走路</span>
                    </p>
                    <div className="mt-2">
                        <ImageUploader type="odds" label="直前オッズ画像 (追加で予想に反映)" images={oddsImages} />
                    </div>
                </div>
                <button 
                    onClick={runBattle}
                    disabled={isBattleLoading}
                    className="w-full bg-gradient-to-r from-red-600 to-orange-600 hover:from-red-500 hover:to-orange-500 text-white font-bold py-4 px-6 rounded-lg shadow-lg flex items-center justify-center gap-3"
                >
                    {isBattleLoading ? <Loader2 className="animate-spin" /> : <Flag className="fill-current" />}
                    バトルスタート！
                </button>
            </div>
            {/* Battle Result Display */}
            {battleResult && (
                <div className="mt-4 bg-gray-800 p-4 rounded text-white animate-in slide-in-from-bottom-5">
                    <h3 className="font-bold mb-2 text-yellow-400 flex items-center gap-2">
                        <Trophy size={16}/> シミュレーション結果
                    </h3>
                    
                    {/* Simulation Logs */}
                    <div className="bg-gray-900 p-2 rounded mb-4 max-h-40 overflow-y-auto border border-gray-700">
                        {battleResult.simulation.logs.map((log, i) => (
                            <div key={i} className="text-xs text-gray-300 mb-1 border-b border-gray-800 pb-1">
                                <span className="font-bold text-blue-400 mr-2">{log.lap}周:</span>
                                {log.content}
                            </div>
                        ))}
                        <div className="text-sm font-bold text-yellow-300 mt-2 p-1 bg-yellow-900/20 text-center rounded">
                            WINNER: {battleResult.simulation.winner}号車
                        </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        {(Object.entries(battleResult.predictions) as [ModelType, any][]).map(([key, pred]) => (
                            <div key={key} className="p-3 bg-gray-700 rounded border border-gray-600">
                                <h4 className="font-bold text-sm mb-1 flex justify-between">
                                    {modelStats[key].name}
                                    <span className="text-[10px] bg-gray-800 px-1 rounded text-gray-400">
                                        自信度: {pred.confidence}%
                                    </span>
                                </h4>
                                <p className="text-xs text-gray-300 mb-2 leading-tight">{pred.logic}</p>
                                <div className="text-xs font-mono bg-black/30 p-2 rounded">
                                    <div className="flex flex-wrap gap-1">
                                    {Array.from(new Set(pred.points)).map((p: any, i: number) => {
                                        const count = pred.points.filter((x: any) => x === p).length;
                                        return (
                                            <span key={i} className="bg-gray-800 px-1 rounded border border-gray-600 text-yellow-300">
                                                {p} {count > 1 && <span className="text-green-400 font-bold">x{count}</span>}
                                            </span>
                                        );
                                    })}
                                    </div>
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            )}
        </div>
        );
    };

    const renderResultTab = () => (
        <div className="space-y-6 animate-in fade-in duration-300">
            <div className="bg-gray-900/50 p-4 rounded-lg border border-gray-700">
                <h2 className="text-lg font-bold text-white mb-4 flex items-center gap-2">
                    <Trophy className="text-yellow-400" />
                    結果判定＆学習・データ管理
                </h2>
                <p className="text-sm text-gray-400 mb-4">
                    レース終了後の確定オッズ/結果画面をアップロードするか、手動で入力してAIの予想精度を検証・学習させます。
                </p>
                <ImageUploader type="result" label="結果・払戻金画像" images={resultImages} />
                <button
                    onClick={analyzeResultAndReflect}
                    disabled={isResultAnalyzing}
                    className="w-full bg-blue-600 hover:bg-blue-500 text-white font-bold py-3 rounded flex items-center justify-center gap-2 mb-4"
                >
                    {isResultAnalyzing ? <Loader2 className="animate-spin" /> : <ScanEye />}
                    画像から判定して反映
                </button>

                {/* Manual Input Section */}
                <div className="bg-gray-800 p-3 rounded border border-gray-700 mb-4 mt-4">
                    <h3 className="text-xs font-bold text-gray-400 mb-2 flex items-center gap-1">
                        <Zap size={12}/> 手動入力で判定
                    </h3>
                    <div className="grid grid-cols-4 gap-2 mb-2">
                         <div className="col-span-1">
                            <label className="text-[9px] text-gray-500 block">1着(車番)</label>
                            <input type="number" placeholder="1" value={manualResult.first} onChange={(e) => setManualResult({...manualResult, first: e.target.value})} 
                                className="w-full bg-gray-900 border border-gray-600 rounded px-2 py-1 text-sm text-white" />
                         </div>
                         <div className="col-span-1">
                            <label className="text-[9px] text-gray-500 block">2着(車番)</label>
                            <input type="number" placeholder="2" value={manualResult.second} onChange={(e) => setManualResult({...manualResult, second: e.target.value})} 
                                className="w-full bg-gray-900 border border-gray-600 rounded px-2 py-1 text-sm text-white" />
                         </div>
                         <div className="col-span-1">
                            <label className="text-[9px] text-gray-500 block">3着(車番)</label>
                            <input type="number" placeholder="3" value={manualResult.third} onChange={(e) => setManualResult({...manualResult, third: e.target.value})} 
                                className="w-full bg-gray-900 border border-gray-600 rounded px-2 py-1 text-sm text-white" />
                         </div>
                         <div className="col-span-1">
                            <label className="text-[9px] text-gray-500 block">3連単配当(円)</label>
                            <input type="number" placeholder="1000" value={manualResult.dividend} onChange={(e) => setManualResult({...manualResult, dividend: e.target.value})} 
                                className="w-full bg-gray-900 border border-gray-600 rounded px-2 py-1 text-sm text-white" />
                         </div>
                    </div>
                    <button 
                        onClick={handleManualResultReflection} 
                        disabled={isResultAnalyzing}
                        className="w-full bg-gray-700 hover:bg-gray-600 text-white text-xs font-bold py-2 rounded flex items-center justify-center gap-2"
                    >
                        {isResultAnalyzing ? <Loader2 className="animate-spin" size={14}/> : <Save size={14}/>}
                        手動データで反映
                    </button>
                </div>
                
                {/* Data Management Section */}
                <div className="border-t border-gray-700 pt-6 mt-6">
                    <h3 className="text-sm font-bold text-gray-300 mb-3 flex items-center gap-2">
                        <FileJson size={16} /> データ管理（インポート/エクスポート）
                    </h3>
                    <div className="grid grid-cols-2 gap-4">
                        <button 
                            onClick={handleExportData}
                            className="bg-gray-800 hover:bg-gray-700 border border-gray-600 text-white text-xs py-2 px-3 rounded flex items-center justify-center gap-2"
                        >
                            <Download size={14} />
                            学習データを保存
                        </button>
                        <label className="bg-gray-800 hover:bg-gray-700 border border-gray-600 text-white text-xs py-2 px-3 rounded flex items-center justify-center gap-2 cursor-pointer">
                            <Upload size={14} />
                            データを復元
                            <input type="file" accept=".json" onChange={handleImportData} className="hidden" />
                        </label>
                    </div>
                </div>

                <div className="border-t border-gray-700 pt-4 mt-4 text-center">
                    <button onClick={resetStats} className="text-xs text-red-400 flex items-center justify-center gap-1 hover:text-red-300 w-full">
                        <RefreshCcw size={12} /> 戦績データをリセット
                    </button>
                </div>
            </div>
        </div>
    );

    return (
        <div className="min-h-screen bg-black text-gray-200 font-sans p-4 max-w-2xl mx-auto pb-24">
            <header className="mb-6 flex items-center justify-between sticky top-0 bg-black/80 backdrop-blur z-40 py-2 border-b border-gray-800">
                <div>
                    <h1 className="text-2xl font-black italic tracking-tighter text-transparent bg-clip-text bg-gradient-to-r from-blue-400 via-indigo-400 to-purple-400">
                        AUTO-RACE AI BATTLE
                    </h1>
                    <p className="text-xs text-gray-500">Gemini 3 Pro Powered</p>
                </div>
                <div className="text-right">
                    <div className="text-[10px] text-gray-500">学習AI レベル</div>
                    <div className="text-xl font-bold text-indigo-400">Lv.{Math.floor(modelStats.learning.totalRaces / 5) + 1}</div>
                </div>
            </header>
            
            {showSaveMessage && (
                <div className="fixed top-20 left-1/2 transform -translate-x-1/2 bg-green-600 text-white px-4 py-2 rounded shadow-lg z-50 flex items-center gap-2 animate-in fade-in slide-in-from-top-2">
                    <Save size={16} /> 保存完了
                </div>
            )}

            <main>
                {activeTab === 'prediction' && renderPredictionTab()}
                {activeTab === 'simulation' && renderSimulationTab()}
                {activeTab === 'battle' && renderBattleTab()}
                {activeTab === 'result' && renderResultTab()}
            </main>

            <nav className="fixed bottom-0 left-0 right-0 bg-black/90 border-t border-gray-800 backdrop-blur-sm z-50">
                <div className="max-w-2xl mx-auto flex justify-between items-center">
                    <TabButton id="prediction" label="予想/準備" icon={Zap} />
                    <TabButton id="simulation" label="レースデータ" icon={SlidersHorizontal} />
                    <TabButton id="battle" label="AIバトル" icon={Swords} />
                    <TabButton id="result" label="結果/学習" icon={Trophy} />
                </div>
            </nav>
        </div>
    );
};

const root = createRoot(document.getElementById('root')!);
root.render(<App />);