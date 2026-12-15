// @ts-nocheck
import anthropicUrl from "../../assets/provider-icons/anthropic.png";
import azureUrl from "../../assets/provider-icons/azure.png";
import baiduUrl from "../../assets/provider-icons/baidu.png";
import cohereUrl from "../../assets/provider-icons/cohere.png";
import deepseekUrl from "../../assets/provider-icons/deepseek.png";
import googleUrl from "../../assets/provider-icons/google.ico";
import groqUrl from "../../assets/provider-icons/groq.png";
import huggingfaceUrl from "../../assets/provider-icons/huggingface.png";
import lingyiUrl from "../../assets/provider-icons/lingyi.png";
import minimaxUrl from "../../assets/provider-icons/minimax.ico";
import mistralUrl from "../../assets/provider-icons/mistral.ico";
import moonshotUrl from "../../assets/provider-icons/moonshot.png";
import nvidiaUrl from "../../assets/provider-icons/nvidia.png";
import ollamaUrl from "../../assets/provider-icons/ollama.png";
import openaiUrl from "../../assets/provider-icons/openai.svg";
import perplexityUrl from "../../assets/provider-icons/perplexity.png";
import siliconflowUrl from "../../assets/provider-icons/siliconflow.png";
import xaiUrl from "../../assets/provider-icons/xai.ico";
import zhipuaiUrl from "../../assets/provider-icons/zhipuai.png";

export const PROVIDER_ICONS: Record<string, string> = {
    openai:      openaiUrl,
    anthropic:   anthropicUrl,
    google:      googleUrl,
    gemini:      googleUrl,
    groq:        groqUrl,
    ollama:      ollamaUrl,
    mistral:     mistralUrl,
    deepseek:    deepseekUrl,
    cohere:      cohereUrl,
    azure:       azureUrl,
    perplexity:  perplexityUrl,
    moonshot:    moonshotUrl,
    nvidia:      nvidiaUrl,
    huggingface: huggingfaceUrl,
    xai:         xaiUrl,
    siliconflow: siliconflowUrl,
    silicon:     siliconflowUrl,
    zhipuai:     zhipuaiUrl,
    baidu:       baiduUrl,
    ernie:       baiduUrl,
    lingyi:      lingyiUrl,
    minimax:     minimaxUrl,
    minimaxi:    minimaxUrl,
};
