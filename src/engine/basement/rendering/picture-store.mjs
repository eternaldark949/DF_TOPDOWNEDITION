// ===== LV0 BASEMENT =====
// The two backends own different pixel storage but make the same decisions about retention.
// A ceiling on resident RGBA pixels, allocated on demand. A missing memory hint gets the smaller cap.
export function pictureLimit(memory=globalThis.navigator?.deviceMemory){
    return (memory>=4?96:64)*1048576;
}

// When both are busy, leave three quarters for artwork and one quarter for composited layers.
// Either can borrow idle space. Never displace visible art to prepare an off-screen tile.
export class pictureStore {
    #entries=new Map();#bytes=0;#layerBytes=0;#frame=0;#free;
    constructor(limit,free){
        this.limit=limit;this.#free=free;
        this.hits=this.builds=this.evictions=this.fallbacks=this.prepared=0;
    }
    beginFrame(){
        this.#frame++;
        this.hits=this.builds=this.evictions=this.fallbacks=this.prepared=0;
    }
    get statistics(){
        return Object.freeze({pictures:this.#entries.size,bytes:this.#bytes,max_bytes:this.limit,layer_bytes:this.#layerBytes,
            hits:this.hits,builds:this.builds,evictions:this.evictions,fallbacks:this.fallbacks,prepared:this.prepared});
    }
    // Prefer the exact density. A sharper neighbour also works for scale-independent paint.
    // A speculative lookup never promotes a tile ahead of the ones actually on screen.
    find(id,key,next,stamp){
        let entry=this.#entries.get(id);
        if(!entry&&next!==undefined){
            const sharper=this.#entries.get(key+'@'+next);
            if(sharper?.scalable)entry=sharper;
        }
        if(entry&&stamp){
            this.#entries.delete(entry.id);this.#entries.set(entry.id,entry);
            entry.frame=this.#frame;this.hits++;
        }
        return entry;
    }
    #remove(entry){
        this.#entries.delete(entry.id);this.#bytes-=entry.bytes;
        if(entry.layer)this.#layerBytes-=entry.bytes;
        this.#free(entry.image);
    }
    // Limit speculative work even on backends without a clock budget.
    canPrepare(bytes){return this.prepared===0&&this.#bytes+bytes<=this.limit;}
    reserve(bytes,layer,stamp){
        if(bytes>this.limit||(!stamp&&this.#bytes+bytes>this.limit))return false;
        while(this.#bytes+bytes>this.limit){
            const preferLayer=this.#layerBytes+(layer?bytes:0)>this.limit/4;
            let victim=null;
            for(const entry of this.#entries.values()){
                // Look past this frame's art for unused preloads and pictures left behind.
                if(entry.frame<this.#frame-1){victim=entry;break;}
                // Recency wins over a soft share. Within the same frame prefer the
                // overrepresented group, then its least recently stamped picture.
                if(!victim||entry.frame<victim.frame||
                    (entry.frame===victim.frame&&entry.layer===preferLayer&&victim.layer!==preferLayer))victim=entry;
            }
            this.#remove(victim);this.evictions++;
        }
        return true;
    }
    keep(id,image,bytes,layer,stamp,packets){
        // Device-pixel effects would change size when a sharper picture is scaled down.
        const scalable=!packets.some(p=>p.material_id||p.material?.shadow||p.material?.blur);
        const entry={id,image,bytes,layer,scalable,frame:stamp?this.#frame:-1};
        this.#entries.set(id,entry);this.#bytes+=bytes;
        if(layer)this.#layerBytes+=bytes;
        this.builds++;if(!stamp)this.prepared++;
        return entry;
    }
    release(prefix=''){
        for(const entry of this.#entries.values())if(entry.id.startsWith(prefix))this.#remove(entry);
    }
}
