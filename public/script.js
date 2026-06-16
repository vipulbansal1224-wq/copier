// Fetch initial IP info on load
document.addEventListener('DOMContentLoaded', async () => {
    try {
        const res = await fetch('/api/ip-info');
        const data = await res.json();
        
        document.getElementById('currentIp').textContent = data.ip;
        document.getElementById('currentLoc').textContent = `(${data.city}, ${data.country})`;
    } catch (e) {
        document.getElementById('currentIp').textContent = 'Unknown';
    }
});

// Handle depth slider UI
document.getElementById('deepCloneToggle').addEventListener('change', (e) => {
    const depthControl = document.getElementById('depthControl');
    if (e.target.checked) {
        depthControl.classList.remove('hidden');
    } else {
        depthControl.classList.add('hidden');
    }
});

document.getElementById('maxDepthInput').addEventListener('input', (e) => {
    document.getElementById('depthVal').textContent = e.target.value;
});

document.getElementById('cloneForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    
    const urlInput = document.getElementById('urlInput').value;
    const useProxy = document.getElementById('useProxyToggle').checked;
    const deepClone = document.getElementById('deepCloneToggle').checked;
    const maxDepth = document.getElementById('maxDepthInput').value;
    const useBrowser = document.getElementById('useBrowserToggle').checked;
    
    const submitBtn = document.getElementById('submitBtn');
    const loader = document.getElementById('loader');
    const btnText = document.querySelector('.btn-text');
    const statusArea = document.getElementById('statusArea');
    const resultArea = document.getElementById('resultArea');
    const downloadLink = document.getElementById('downloadLink');
    const proxyUsedInfo = document.getElementById('proxyUsedInfo');

    // Reset UI
    resultArea.classList.add('hidden');
    proxyUsedInfo.classList.add('hidden');
    statusArea.classList.remove('hidden');
    
    // Set loading state
    submitBtn.disabled = true;
    if (useProxy) {
        btnText.textContent = 'Finding Random IP & Cloning...';
    } else {
        btnText.textContent = 'Cloning...';
    }
    loader.classList.remove('hidden');

    try {
        const response = await fetch('/api/clone', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({ url: urlInput, useProxy, deepClone, maxDepth, useBrowser })
        });

        const data = await response.json();

        if (response.ok && data.success) {
            // Success State
            statusArea.classList.add('hidden');
            resultArea.classList.remove('hidden');
            downloadLink.href = data.downloadUrl;
            
            if (data.proxyUsed) {
                document.getElementById('proxyIpUsed').textContent = data.proxyUsed.ip || 'Unknown';
                document.getElementById('proxyLocUsed').textContent = `${data.proxyUsed.city || ''}, ${data.proxyUsed.country || ''}`.trim() || 'Unknown';
                proxyUsedInfo.classList.remove('hidden');
            }
        } else {
            throw new Error(data.error || 'Failed to clone website');
        }

    } catch (error) {
        statusArea.classList.add('hidden');
        alert(error.message);
    } finally {
        submitBtn.disabled = false;
        btnText.textContent = 'Clone Website';
        loader.classList.add('hidden');
    }
});
