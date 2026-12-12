# Mika · Live2D 模型结构与最终素材

本文记录确认使用的 **Cubism 动态虹膜版**。模型含 20 张原生 ArtMesh，浏览器另叠加 4 张四肢 PNG。

## 打开预览

在 `D:\desktop\mika` 目录启动本地服务：

```powershell
python -m http.server 8766 --bind 127.0.0.1
```

打开 [最终版预览](http://127.0.0.1:8766/cubism/web/winged.html?nativeGaze=1)。移动鼠标可转头并带动视线。页面也可测试眨眼、说话、羽翼摆动和表情。点「脸部特写」可以检查眼睛。地址里的 `nativeGaze=1` 指向本 README 对应的版本，根目录入口仍指向普通羽翼预览。

## 最终导出文件

| 文件 | 用途 |
| --- | --- |
| [Mika_Gaze_Mouth_Arc_Switch.model3.json](cubism/native-gaze/Mika_Gaze_Mouth_Arc_Switch.model3.json) | 最终模型入口，可在 Cubism Viewer 中加载 |
| [Mika_Gaze_Mouth_Arc_Switch.moc3](cubism/native-gaze/Mika_Gaze_Mouth_Arc_Switch.moc3) | 运行模型，包含独立虹膜、眨眼、口型、头部及羽翼绑定 |
| [texture_mouth_arc.png](cubism/native-gaze/Mika_Winged_Rig.4096/texture_mouth_arc.png) | 最终图集，包含确认的脸底和清理后的躯干 |
| [Mika_Winged_Rig.physics3.json](cubism/native-gaze/Mika_Winged_Rig.physics3.json) | 物理设置 |
| [Mika_Winged_Rig.cdi3.json](cubism/native-gaze/Mika_Winged_Rig.cdi3.json) | 参数和部件显示信息 |
| [Mika_Winged_Rig.cmo3](cubism/native-gaze/Mika_Winged_Rig.cmo3) | Cubism 编辑工程。网页最终图集的躯干清理及左发束导出修复在运行包中另外应用，重新导出后应复核 |
| [Mika_Winged_Rig.psd](Project-Backup/cubism/Mika_Winged_Rig.psd) | 原始羽翼工程的分层素材 |
| [viewer.js](cubism/web/viewer.js) | 鼠标输入、演示按钮及四肢叠加 |

表情文件与模型入口放在同一目录，入口登记了 10 个 `Mika_Reference_*.exp3.json`，分别为自然、微笑、闭眼笑、惊讶、平静、开心、不悦、张嘴、眨单眼和开口笑。

## 全部 Cubism 图层

下表按默认绘制顺序从后到前列出。层序为模型内部数值，动画时个别图层可由参数调整。L/R 沿用工程里的图层 ID。

| 层序 | 网格 ID | 部件 |
| ---: | --- | --- |
| 10 | `ArtMeshBackHair` | 完整后发 |
| 15 | `ArtMeshWingsL` | 左翼，绕 `WingRootL` 摆动 |
| 16 | `ArtMeshWingsR` | 右翼，绕 `WingRootR` 摆动 |
| 20 | `ArtMeshTopwear` | 一体躯干，含脖子、领子、蝴蝶结、上衣、长袖、裙摆和衣饰 |
| 50 | `ArtMeshFace` | 修过眼窝和发丝边缘的脸底 |
| 70 | `ArtMeshFrontHairR` | 右侧发束，跟随头部 |
| 80 | `ArtMeshFrontHair` | 刘海及前发 |
| 90 | `ArtMeshHeadwear` | 花饰、发髻及丝带等头饰 |
| 100 | `ArtMeshEyewhiteR` | 右眼白及右虹膜裁剪源 |
| 110 | `ArtMeshEyelashR` | 右眼睁眼底图及睫毛 |
| 115 | `ArtMeshImage_2` | 右眼独立虹膜，使用右眼白裁剪 |
| 120 | `ArtMeshEyewhiteL` | 左眼白及左虹膜裁剪源 |
| 130 | `ArtMeshEyelashL` | 左眼睁眼底图及睫毛 |
| 135 | `ArtMeshImage` | 左眼独立虹膜，使用左眼白裁剪 |
| 140 | `ArtMeshEyeCloseL` | 左闭眼线 |
| 150 | `ArtMeshEyeCloseR` | 右闭眼线 |
| 160 | `ArtMeshMouthClose` | 闭嘴口型 |
| 160 | `ArtMeshImage_3` | Closed-mouth arc |
| 170 | `ArtMeshMouthOpen` | 张嘴口型 |
| 500 | `ArtMeshFrontHairL` | 左侧发束，跟随头部 |

## 最终采用的图片

| 部件 | 文件 |
| --- | --- |
| 脸底 | [Face_Base_Strand_Restored.png](cubism/native-gaze/Eye-Layer-Review/Combined/Face_Base_Strand_Restored.png) |
| 独立虹膜 | [左 Iris_Precise_L.png](cubism/native-gaze/Iris_Precise_L.png) · [右 Iris_Precise_R.png](cubism/native-gaze/Iris_Precise_R.png)。从旧版原画拆出，包含原画瞳孔和白色高光 |
| 睁眼底图 | [左 Open_Bottom_Matched_L.png](cubism/native-gaze/Open_Bottom_Matched_L.png) · [右 Open_Bottom_Matched_R.png](cubism/native-gaze/Open_Bottom_Matched_R.png) |
| 眼白及虹膜裁剪 | [左 Clip_Original_Opening_L.png](cubism/native-gaze/Clip_Original_Opening_L.png) · [右 Clip_Original_Opening_R.png](cubism/native-gaze/Clip_Original_Opening_R.png) |
| 闭眼线 | [左 L_Closed.png](cubism/native-gaze/Eye-Layer-Review/Combined/L_Closed.png) · [右 R_Closed.png](cubism/native-gaze/Eye-Layer-Review/Combined/R_Closed.png) |
| 后发、侧发束、刘海、头饰、口型 | 采用 [羽翼分层 PSD](Project-Backup/cubism/Mika_Winged_Rig.psd) 中对应图层。运行时读取最终图集 |
| 一体躯干 | [躯干分层源图](Project-Backup/cubism/torso-wings-review/01_Torso_No_Wings.png)。肩部发束清理后的实际像素在 [最终图集](cubism/native-gaze/Mika_Winged_Rig.4096/texture_mouth_arc.png)，可看 [清理对照](cubism/native-gaze/Torso_Hair_Cleanup.png) |
| 左右翅膀 | [完整羽翼素材](Project-Backup/cubism/torso-wings-review/Wing_L_Complete.png)，摆位后的左右翅膀见羽翼分层 PSD |
| 四肢 | [左臂](cubism/limb-parts/Arm_L_Fitted.png) · [右臂](cubism/limb-parts/Arm_R_Fitted.png) · [左腿](cubism/limb-parts/Leg_L_Fitted.png) · [右腿](cubism/limb-parts/Leg_R_Fitted.png)。手部采用原画手型，腿部含袜饰和鞋 |

四肢是浏览器合成层，位于 Cubism 模型之后叠画，PNG 的透明边界负责袖口和前裙下缘的遮挡。它们尚未写入 MOC3 或绑定关节，因此只打开 `model3.json` 的 Cubism Viewer 不会显示四肢。

## 主要参数

| 参数 | 作用 |
| --- | --- |
| `ParamAngleX`、`ParamAngleY`、`ParamAngleZ` | 转头与歪头 |
| `ParamEyeBallX`、`ParamEyeBallY` | 水平与垂直视线，移动左右独立虹膜 |
| `ParamEyeLOpen`、`ParamEyeROpen` | 睁闭眼，协调眼皮、虹膜显隐和闭眼线 |
| `ParamMouthOpenY` | 张嘴 |
| `ParamWingRootSwing` | 左右翼分别绕各自翼根摆动 |
| `ParamBreath` | ??????? Cubism ????????? 4.8 ? |

[Mouth_Close_Arc.png](cubism/native-gaze/Mouth_Close_Arc.png) is the final closed-mouth texture.

## Windows 桌宠

双击桌面的 **Mika 桌宠** 快捷方式即可启动。左键拖动角色，右键打开动作菜单，也可以取消置顶或退出。桌宠会自行启动本地资源服务，无需先运行网页的 8766 服务。

桌宠入口为 [desktop-pet/main.cjs](desktop-pet/main.cjs)。重建快捷方式时，将 `desktop-pet/runtime/electron.exe` 设为目标，并把 `desktop-pet/main.cjs` 的绝对路径传给它。
