// Standalone forward exploration. Input: plain draw table and unlabeled requests.
// No planner modules, heuristics, depth bound, target masks or time cutoff.
#include <algorithm>
#include <array>
#include <cassert>
#include <cstdint>
#include <iostream>
#include <vector>
#include <unordered_map>
#include <unordered_set>
using namespace std;
using Key=uint64_t;
struct Draw { int id,cat,cost,value,skill,weight; };
struct Bag {
    array<int,7> item{};
    int n=0,cost=0;
    Key key() const {
        Key v=0;
        for(int i=0;i<n;i++)v=(v<<8)|item[i];
        return v;
    }
    void add(int x,int price) {
        assert(n<7);
        int j=n++;
        while(j&&item[j-1]>x){item[j]=item[j-1];--j;}
        item[j]=x;
        cost+=price;
    }
    int count(int x) const {return std::count(item.begin(),item.begin()+n,x);}
};
struct Node { Bag bag; int stage,prev,draw,closing; };
struct Goal { int line,mark; };
struct Graph {
    int mode,budget,space,nativeCount;
    array<int,512> native{},maximum{},allowedCount{};
    vector<Draw> d{{}};
    vector<int> regular,allRegular,deletion,specialRes,slotFirst,high,defense;
    vector<vector<int>> closer;
    unordered_map<Key,vector<Goal>> queries;
    vector<Node> q;
    unordered_set<Key> seen;
    uint64_t edges=0,closures=0;
    int hits=0,goalCount=0;
    // Only monotone effects may be removed from the alphabet. Check the
    // full lottery (including these omitted draws) for rejection outcomes.
    bool permanent(const Draw &e) const {
        return e.cat==19 || e.cat==15 || (e.cat==20 && native[e.skill]==0);
    }
    void read() {
        int ns,nt;
        cin>>mode>>budget>>space>>nativeCount>>ns>>nt>>goalCount;
        for(int i=0,id,base,mx;i<ns;i++){cin>>id>>base>>mx;native.at(id)=base;maximum.at(id)=mx;}
        assert(nt<256);
        for(int i=1;i<=nt;i++){
            Draw e;cin>>e.id>>e.cat>>e.cost>>e.value>>e.skill>>e.weight;
            d.push_back(e);
        }
        for(int j=0;j<goalCount;j++){
            Bag b;int line,n,mark;
            cin>>line>>n>>mark;
            for(int i=0,x;i<n;i++){cin>>x;b.add(x,d.at(x).cost);}
            for(int i=0;i<n;i++){
                int x=b.item[i];allowedCount[x]=max(allowedCount[x],b.count(x));
            }
            queries[b.key()].push_back({line,mark});
        }
        for(int i=1;i<=nt;i++){
            auto e=d[i];
            if(e.id==149)deletion.push_back(i);
            if(e.cat==15){if(allowedCount[i])specialRes.push_back(i);continue;}
            if(!e.weight)continue;
            allRegular.push_back(i);
            if(e.cat==13)defense.push_back(i);
            if(e.cat==20&&e.cost>=9)high.push_back(i);
            if(e.cat==19&&e.value<=2&&allowedCount[i])slotFirst.push_back(i);
            if(!permanent(e)||allowedCount[i])regular.push_back(i);
        }
        // Highest affordable positive defense, earlier table row wins ties.
        closer.resize(budget+61);
        for(int r=1;r<(int)closer.size();r++){
            int top=0,id=-1;
            for(int i=1;i<=nt;i++){
                auto e=d[i];if(e.cat!=13||e.cost>r||e.cost<=0||e.value<=0)continue;
                if(e.cost>top){top=e.cost;id=e.id;closer[r].clear();}
                if(id==e.id)closer[r].push_back(i);
            }
            assert(!closer[r].empty());
        }
        assert(!deletion.empty()&&space>=2&&budget>=10);
        for(int i:defense)assert(d[i].cost<=budget);
    }
    bool invalid(const Bag &b,int x,bool third=false) const {
        auto e=d[x];
        if(b.cost+e.cost>budget)return true;
        if(e.cat==19)return e.value>space;
        if(e.cat!=20)return false;
        int level=native[e.skill],used=nativeCount;
        for(int k=0;k<b.n;k++){
            auto t=d[b.item[k]];if(t.cat!=20)continue;
            if(t.skill==e.skill){
                if(third&&t.value<0)return true;
                level+=t.value;
            }
            if(!native[t.skill]&&t.value>0)used++;
        }
        if(e.value<0)return !native[e.skill]||level==0;
        return level>=maximum[e.skill]||(!level&& !native[e.skill] &&used>=5);
    }
    // Apply to the actual retained multiset. No division into temporary and
    // final records. Identical skill levels are interchangeable in this table.
    Bag apply(Bag b,int x) const {
        const auto e=d[x];
        if(e.cat==20){
            for(int i=0;i<b.n;i++){
                const auto t=d[b.item[i]];
                if(t.cat==20&&t.skill==e.skill&&t.value==-e.value){
                    b.cost-=t.cost;
                    for(int k=i+1;k<b.n;k++)b.item[k-1]=b.item[k];
                    --b.n;return b;
                }
            }
        }
        b.add(x,e.cost);
        if(e.cat==13||e.cat==14){
            auto matches=[&](Draw t){return t.cat==e.cat&&(e.cat==13||(t.id-89)/10==(e.id-89)/10);};
            int total=0;
            for(int i=0;i<b.n;i++)if(matches(d[b.item[i]]))total+=d[b.item[i]].value;
            if(!total){
                int j=0;
                for(int i=0;i<b.n;i++){
                    int y=b.item[i];if(matches(d[y]))b.cost-=d[y].cost;else b.item[j++]=y;
                }
                b.n=j;
            }
        }
        return b;
    }
    void emit(int parent,int draw,int closing,int repeat=1) {
        vector<pair<int,int>> route;
        if(closing)route.push_back({closing+256,1});
        if(draw)route.push_back({draw,repeat});
        for(int i=parent;i>0;i=q[i].prev){
            if(q[i].closing)route.push_back({q[i].closing+256,1});
            route.push_back({q[i].draw,1});
        }
        reverse(route.begin(),route.end());
        for(auto [x,n]:route)cout<<' '<<x<<':'<<n;
        cout<<'\n';
    }
    void match(const Bag &b,int parent,int draw,int closing,int repeat=1){
        auto it=queries.find(b.key());if(it==queries.end())return;
        for(auto &g:it->second)if(g.line>=0&&(!g.mark||g.mark==closing)){
            cout<<"H "<<g.line;emit(parent,draw,closing,repeat);g.line=-1;hits++;
        }
    }
    void push(const Bag &b,int stage,int parent,int draw,int closing=0){
        if(b.cost>budget)return; // A restart is a return to the root.
        if(b.n==7||b.cost==budget){match(b,parent,draw,closing);return;}
        if(b.n==6){
            assert(!closing&&stage==3);
            // Collapse a mandatory edge. Its cancellation may reopen the graph.
            for(int x:closer.at(budget-b.cost)){
                closures++;push(apply(b,x),stage,parent,draw,x);
            }
            return;
        }
        // A rejected normal second draw leaves one failure. Keep this bit
        // separate from successful draws that return to the same multiset.
        Key key=b.key()|((Key(stage*2+(draw<0)))<<56);
        if(seen.insert(key).second)q.push_back({b,stage,parent,draw,closing});
    }
    void edge(int parent,int x,int stage){
        const auto &b=q[parent].bag;
        if(permanent(d[x])&&b.count(x)>=allowedCount[x])return;
        edges++;push(apply(b,x),stage,parent,x);
    }
    void run(){
        push({},0,-1,0);
        for(size_t h=0;h<q.size();h++){
            if(hits==goalCount)break;
            Node u=q[h];const auto &b=u.bag;
            if(!mode&&u.stage==0){for(int x:defense)edge(h,x,1);}
            else if(!mode&&u.stage==1){
                for(int x:allRegular)if(d[x].cat==20){
                    if(invalid(b,x))push(b,3,h,-x);else edge(h,x,3);
                }
            }else if(u.stage==0){for(int x:deletion)edge(h,x,1);}
            else if(u.stage==1){
                if(mode==1){for(int x:specialRes)edge(h,x,2);}
                else for(int x=1;x<(int)d.size();x++)if(d[x].id==61)edge(h,x,2);
            }else if(u.stage==2&&mode==2){for(int x:slotFirst)edge(h,x,3);}
            else if(u.stage==2){
                for(int x:high){
                    assert(b.cost+d[x].cost<=budget);
                    if(invalid(b,x,true))match(b,h,-x,0,50);else edge(h,x,3);
                }
            }else{
                // Failed ordinary draws only change the streak. One legal
                // rejection can be repeated until termination, any success
                // resets the streak. Test only at a queried multiset.
                if(queries.count(b.key()))for(int x:allRegular)if(invalid(b,x)){
                    match(b,h,-x,0,50-(u.draw<0));break;
                }
                for(int x:regular)if(!invalid(b,x))edge(h,x,3);
            }
        }
        cout<<"G "<<q.size()<<' '<<edges<<' '<<closures<<' '<<hits<<' '<<goalCount<<' '<<(hits<goalCount)<<'\n';
    }
};
int main(){
    ios::sync_with_stdio(false);cin.tie(nullptr);
    int groups;cin>>groups;
    while(groups--){Graph g;g.read();assert(cin);g.run();}
}
