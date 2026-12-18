-- Test the actual Load / Confirm buttons. No sale API is available.
local function td(name, fields)
    return {get_full_name=function()return name end,get_fields=function()return fields or {} end,get_methods=function()return {} end}
end
local arrayType=td("snow.data.EquipmentInventoryData[]")
local current=arr({},8,"gear")
current.get_type_definition=function()return arrayType end
manager.fields._CurrentEquipmentInventoryList=current
manager.get_type_definition=function()return td("snow.data.EquipDataManager",{
    {get_name=function()return "_CurrentEquipmentInventoryList"end,get_type=function()return arrayType end,is_static=function()return false end}
})end
local listKey="<InventoryDataList>k__BackingField"
local others=arr({},8,"set")
local second=obj({_IsUsing=true,[listKey]=others},"set")
manager.fields._PlEquipMySetList=arr({target,second},2,"set")
local items=box.fields._WeaponArmorInventoryList.fields.mItems
items.length=32
local coral=box.fields._LvBuffCageInventoryList
function coral:call(method,index)
    if method=="get_Count" then return 8 end
    assert(method=="get_Item");return petalaces[index+1]
end
-- Current gear is identical to the target, but in different box slots.
for i=1,8 do
    if i~=7 then
        local copy=clone(RAW.items[i].item)
        copy.InventoryIndex=i+7
        equipment[i+8]=gear(copy)
        current.values[i]=equipment[i+8]
    else current.values[i]=refs[i] end
end
local function click(action)
    clickedPage=2
    imgui.button=function(label)return label:find("##ELM_page_2",1,true)~=nil or label==action.."##"..MOCK_INDEX[1].relativePath end
    drawUI()
end
local function keep(on)
    imgui.button=function(label)return label:find("##ELM_page_4",1,true)~=nil end
    imgui.checkbox=function(label,value)if label=="保留普通方案原装备" then return true,on end return false,value end
    drawUI()
end
currentPlan=clone(ORDINARY)
local function rejected(reason,change)
    local writes=setWrites
    click("加载");if change then change() end
    click("确认导入覆盖")
    local msg=ELM_GetInventoryStatus()
    assert(msg:find("拒绝覆盖",1,true) and msg:find(reason,1,true) and labels[msg],msg)
    assert(setWrites==writes and gearWrites==0 and clears==0 and creates==0 and target.fields._Name=="Old","partial write before rejection")
end
for _,i in ipairs({1,2,3,4,5,6,8}) do
    local prev=current.values[i]
    rejected("当前穿戴",function()current.values[i]=refs[i]end)
    assert(ELM_GetInventoryStatus():find("保留普通方案原装备"))
    current.values[i]=prev
    rejected("个人组合 2",function()others.values[i]=refs[i]end)
    others.values[i]=nil
end
current.length=7;rejected("无法确认");current.length=8
others.length=7;rejected("结构不完整");others.length=8
others.values[2]=gear(RAW.items[2].item)
others.values[2].fields["<InventoryIndex>k__BackingField"]=500
rejected("失效引用");others.values[2]=nil
keep(true)
items.length=16;rejected("空间不足");items.length=32
-- Simulate native clear() leaving the reference list intact.
function target:call(method)
    assert(method=="clear")
    for i=1,8 do assert(refs[i]==nil,"reset still points at old equipment") end
end
local boxList=box.fields._WeaponArmorInventoryList
boxList.fields.mSize=16
items.owner="box"
sdk.create_instance=function()
    creates=creates+1
    local item=obj({},"new")
    function item:call(method)
        if method=="clear" then clears=clears+1;self.fields._IdVal=0;return end
        if method=="getWeaponBaseData" or method=="getWeaponData" or method=="openCustombuildup" then return end
        error(method)
    end
    return item
end
local before={}
for i=1,8 do before[i]=refs[i] end
others.values[8]=refs[8]
current.values[1]=refs[1]
click("加载");click("确认导入覆盖")
assert(target.fields._Name==ORDINARY.mySetInfo.Name,ELM_GetInventoryStatus())
assert(gearWrites==0 and clears==0 and creates==7)
for i=1,8 do
    if i~=7 then
        assert(before[i]==equipment[i] and refs[i]~=before[i] and before[i].fields._IdVal>0)
        assert(refs[i].fields._IdVal==ORDINARY.inventoryList[i].IdVal)
    end
end
assert(others.values[8]==before[8] and current.values[1]==before[1])
-- Same IDs as worn items, but all seven new instances are exclusive to slot 1.
keep(false)
currentPlan.mySetInfo.Name="第二套"
click("加载");click("确认导入覆盖")
assert(target.fields._Name=="第二套" and clears==7 and gearWrites==0,ELM_GetInventoryStatus())
assert(others.values[8]==before[8] and current.values[1]==before[1])
-- A truly blank target has no original objects to clear.
for i=1,8 do refs[i]=nil end
target.fields._IsUsing=false
currentPlan.mySetInfo.Name="空栏位"
click("加载")
assert(target.fields._Name=="空栏位" and clears==7 and gearWrites==0,ELM_GetInventoryStatus())
realio.write("ORDINARY_IMPORT_OK\n")
