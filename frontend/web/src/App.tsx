import { ConnectButton } from '@rainbow-me/rainbowkit';
import '@rainbow-me/rainbowkit/styles.css';
import React, { useEffect, useState } from "react";
import { getContractReadOnly, getContractWithSigner } from "./components/useContract";
import "./App.css";
import { useAccount } from 'wagmi';
import { useFhevm, useEncrypt, useDecrypt } from '../fhevm-sdk/src';

interface TaskData {
  id: string;
  name: string;
  description: string;
  creator: string;
  timestamp: number;
  publicValue1: number;
  publicValue2: number;
  isVerified: boolean;
  decryptedValue: number;
  encryptedValueHandle?: string;
  status: string;
  category: string;
}

const App: React.FC = () => {
  const { address, isConnected } = useAccount();
  const [loading, setLoading] = useState(true);
  const [tasks, setTasks] = useState<TaskData[]>([]);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [creatingTask, setCreatingTask] = useState(false);
  const [transactionStatus, setTransactionStatus] = useState<{ visible: boolean; status: "pending" | "success" | "error"; message: string; }>({ 
    visible: false, 
    status: "pending", 
    message: "" 
  });
  const [newTaskData, setNewTaskData] = useState({ 
    name: "", 
    description: "", 
    encryptedValue: "",
    category: "Development"
  });
  const [selectedTask, setSelectedTask] = useState<TaskData | null>(null);
  const [decryptedValue, setDecryptedValue] = useState<number | null>(null);
  const [isDecrypting, setIsDecrypting] = useState(false);
  const [contractAddress, setContractAddress] = useState("");
  const [fhevmInitializing, setFhevmInitializing] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("All");
  const [showStats, setShowStats] = useState(false);
  const [showFAQ, setShowFAQ] = useState(false);
  const { status, initialize, isInitialized } = useFhevm();
  const { encrypt, isEncrypting } = useEncrypt();
  const { verifyDecryption, isDecrypting: fheIsDecrypting } = useDecrypt();

  useEffect(() => {
    const initFhevmAfterConnection = async () => {
      if (!isConnected || isInitialized || fhevmInitializing) return;
      try {
        setFhevmInitializing(true);
        await initialize();
      } catch (error) {
        console.error('Failed to initialize FHEVM:', error);
        setTransactionStatus({ 
          visible: true, 
          status: "error", 
          message: "FHEVM initialization failed." 
        });
        setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      } finally {
        setFhevmInitializing(false);
      }
    };
    initFhevmAfterConnection();
  }, [isConnected, isInitialized, initialize, fhevmInitializing]);

  useEffect(() => {
    const loadDataAndContract = async () => {
      try {
        await loadData();
        if (isConnected) {
          const contract = await getContractReadOnly();
          if (contract) setContractAddress(await contract.getAddress());
        }
      } catch (error) {
        console.error('Failed to load data:', error);
      } finally {
        setLoading(false);
      }
    };
    loadDataAndContract();
  }, [isConnected]);

  const loadData = async () => {
    setIsRefreshing(true);
    try {
      const contract = await getContractReadOnly();
      if (!contract) {
        setTasks([]);
        return;
      }
      const businessIds = await contract.getAllBusinessIds();
      const tasksList: TaskData[] = [];
      for (const businessId of businessIds) {
        try {
          const businessData = await contract.getBusinessData(businessId);
          const statuses = ["Todo", "In Progress", "Review", "Done"];
          const categories = ["Development", "Audit", "Research", "Design"];
          tasksList.push({
            id: businessId,
            name: businessData.name,
            description: businessData.description,
            creator: businessData.creator,
            timestamp: Number(businessData.timestamp),
            publicValue1: Number(businessData.publicValue1) || 0,
            publicValue2: Number(businessData.publicValue2) || 0,
            isVerified: businessData.isVerified,
            decryptedValue: Number(businessData.decryptedValue) || 0,
            status: statuses[Number(businessData.publicValue2) % 4] || "Todo",
            category: categories[Number(businessData.publicValue1) % 4] || "Development"
          });
        } catch (e) {
          console.error('Error loading business data:', e);
        }
      }
      setTasks(tasksList);
    } catch (e) {
      console.error('Failed to load data:', e);
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Failed to load data" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      setTasks([]);
    } finally { 
      setIsRefreshing(false); 
    }
  };

  const handleCreateClick = () => {
    if (!isConnected) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Connect wallet to create tasks" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    if (!isInitialized || fhevmInitializing) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM initializing..." 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    setShowCreateModal(true);
  };

  const createTask = async () => {
    if (!isConnected || !address || !isInitialized) { 
      setTransactionStatus({ visible: true, status: "error", message: "Connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return; 
    }
    setCreatingTask(true);
    setTransactionStatus({ visible: true, status: "pending", message: "Creating task with FHE..." });
    try {
      const contract = await getContractWithSigner();
      if (!contract) throw new Error("No contract");
      const taskId = `task-${Date.now()}`;
      const encryptedValue = parseInt(newTaskData.encryptedValue) || 0;
      const encryptedResult = await encrypt(contractAddress, address, encryptedValue);
      const categoryMap: {[key: string]: number} = {
        "Development": 0,
        "Audit": 1,
        "Research": 2,
        "Design": 3
      };
      const tx = await contract.createBusinessData(
        taskId,
        newTaskData.name,
        encryptedResult.encryptedData,
        encryptedResult.proof,
        categoryMap[newTaskData.category] || 0,
        0,
        newTaskData.description
      );
      setTransactionStatus({ visible: true, status: "pending", message: "Waiting for confirmation..." });
      await tx.wait();
      setTransactionStatus({ visible: true, status: "success", message: "Task created!" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      await loadData();
      setShowCreateModal(false);
      setNewTaskData({ name: "", description: "", encryptedValue: "", category: "Development" });
    } catch (e: any) {
      const errorMessage = e.message?.includes("user rejected transaction") 
        ? "Transaction rejected" 
        : "Submission failed: " + (e.message || "Unknown error");
      setTransactionStatus({ visible: true, status: "error", message: errorMessage });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    } finally { 
      setCreatingTask(false); 
    }
  };

  const handleDecryptClick = async (taskId: string) => {
    if (!isConnected || !isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Connect wallet to decrypt" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null;
    }
    return await decryptData(taskId);
  };

  const decryptData = async (taskId: string): Promise<number | null> => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null; 
    }
    setIsDecrypting(true);
    try {
      const contractRead = await getContractReadOnly();
      if (!contractRead) return null;
      const businessData = await contractRead.getBusinessData(taskId);
      if (businessData.isVerified) {
        const storedValue = Number(businessData.decryptedValue) || 0;
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Data already verified" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        return storedValue;
      }
      const contractWrite = await getContractWithSigner();
      if (!contractWrite) return null;
      const encryptedValueHandle = await contractRead.getEncryptedValue(taskId);
      const result = await verifyDecryption(
        [encryptedValueHandle],
        contractAddress,
        (abiEncodedClearValues: string, decryptionProof: string) => 
          contractWrite.verifyDecryption(taskId, abiEncodedClearValues, decryptionProof)
      );
      setTransactionStatus({ visible: true, status: "pending", message: "Verifying decryption..." });
      const clearValue = result.decryptionResult.clearValues[encryptedValueHandle];
      await loadData();
      setTransactionStatus({ visible: true, status: "success", message: "Data decrypted successfully!" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      return Number(clearValue);
    } catch (e: any) { 
      if (e.message?.includes("Data already verified")) {
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Data is already verified" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        await loadData();
        return null;
      }
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Decryption failed: " + (e.message || "Unknown error") 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null; 
    } finally { 
      setIsDecrypting(false); 
    }
  };

  const handleCheckAvailability = async () => {
    if (!isConnected) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Connect wallet first" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    try {
      const contract = await getContractReadOnly();
      if (!contract) return;
      const available = await contract.isAvailable();
      if (available) {
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Contract is available" 
        });
        setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 2000);
      }
    } catch (e) {
      console.error(e);
    }
  };

  const filteredTasks = tasks.filter(task => {
    const matchesSearch = task.name.toLowerCase().includes(searchTerm.toLowerCase()) || 
                         task.description.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesCategory = selectedCategory === "All" || task.category === selectedCategory;
    return matchesSearch && matchesCategory;
  });

  const todoTasks = filteredTasks.filter(task => task.status === "Todo");
  const inProgressTasks = filteredTasks.filter(task => task.status === "In Progress");
  const reviewTasks = filteredTasks.filter(task => task.status === "Review");
  const doneTasks = filteredTasks.filter(task => task.status === "Done");

  const stats = {
    total: tasks.length,
    completed: tasks.filter(t => t.status === "Done").length,
    encrypted: tasks.filter(t => !t.isVerified).length,
    decrypted: tasks.filter(t => t.isVerified).length
  };

  const faqItems = [
    { question: "What is FHE?", answer: "Fully Homomorphic Encryption allows computations on encrypted data." },
    { question: "How are tasks encrypted?", answer: "Task rewards are encrypted using Zama FHE before being stored on-chain." },
    { question: "Who can decrypt tasks?", answer: "Only authorized parties with proper decryption keys can reveal encrypted data." },
    { question: "What data is public?", answer: "Task name, description, and status are publicly visible. Rewards are encrypted." }
  ];

  if (loading) return (
    <div className="loading-screen">
      <div className="fhe-spinner"></div>
      <p>Loading FHE Task Board...</p>
    </div>
  );

  return (
    <div className="app-container">
      <header className="app-header">
        <div className="logo">
          <h1>FHE Task Board</h1>
          <p>Confidential DAO Task Management</p>
        </div>
        <div className="header-actions">
          <button className="check-btn" onClick={handleCheckAvailability}>
            Check Contract
          </button>
          <button 
            onClick={handleCreateClick} 
            className="create-btn"
            disabled={!isConnected || !isInitialized}
          >
            + New Task
          </button>
          <div className="wallet-connect-wrapper">
            <ConnectButton accountStatus="address" chainStatus="icon" showBalance={false}/>
          </div>
        </div>
      </header>

      <div className="main-content">
        <div className="controls-panel">
          <div className="search-box">
            <input 
              type="text" 
              placeholder="Search tasks..." 
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>
          <div className="filter-controls">
            <select 
              value={selectedCategory} 
              onChange={(e) => setSelectedCategory(e.target.value)}
            >
              <option value="All">All Categories</option>
              <option value="Development">Development</option>
              <option value="Audit">Audit</option>
              <option value="Research">Research</option>
              <option value="Design">Design</option>
            </select>
            <button className="stats-btn" onClick={() => setShowStats(!showStats)}>
              {showStats ? "Hide Stats" : "Show Stats"}
            </button>
            <button className="faq-btn" onClick={() => setShowFAQ(!showFAQ)}>
              FAQ
            </button>
            <button 
              className="refresh-btn" 
              onClick={loadData} 
              disabled={isRefreshing}
            >
              {isRefreshing ? "Refreshing..." : "Refresh"}
            </button>
          </div>
        </div>

        {showStats && (
          <div className="stats-panel">
            <div className="stat-card">
              <div className="stat-value">{stats.total}</div>
              <div className="stat-label">Total Tasks</div>
            </div>
            <div className="stat-card">
              <div className="stat-value">{stats.completed}</div>
              <div className="stat-label">Completed</div>
            </div>
            <div className="stat-card">
              <div className="stat-value">{stats.encrypted}</div>
              <div className="stat-label">Encrypted</div>
            </div>
            <div className="stat-card">
              <div className="stat-value">{stats.decrypted}</div>
              <div className="stat-label">Decrypted</div>
            </div>
          </div>
        )}

        {showFAQ && (
          <div className="faq-panel">
            <h3>Frequently Asked Questions</h3>
            <div className="faq-list">
              {faqItems.map((item, index) => (
                <div className="faq-item" key={index}>
                  <div className="faq-question">{item.question}</div>
                  <div className="faq-answer">{item.answer}</div>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="kanban-board">
          <div className="kanban-column">
            <div className="column-header">
              <h3>Todo</h3>
              <span className="column-count">{todoTasks.length}</span>
            </div>
            <div className="tasks-list">
              {todoTasks.map(task => (
                <TaskCard 
                  key={task.id} 
                  task={task} 
                  onClick={() => setSelectedTask(task)}
                  onDecrypt={() => handleDecryptClick(task.id)}
                />
              ))}
            </div>
          </div>

          <div className="kanban-column">
            <div className="column-header">
              <h3>In Progress</h3>
              <span className="column-count">{inProgressTasks.length}</span>
            </div>
            <div className="tasks-list">
              {inProgressTasks.map(task => (
                <TaskCard 
                  key={task.id} 
                  task={task} 
                  onClick={() => setSelectedTask(task)}
                  onDecrypt={() => handleDecryptClick(task.id)}
                />
              ))}
            </div>
          </div>

          <div className="kanban-column">
            <div className="column-header">
              <h3>Review</h3>
              <span className="column-count">{reviewTasks.length}</span>
            </div>
            <div className="tasks-list">
              {reviewTasks.map(task => (
                <TaskCard 
                  key={task.id} 
                  task={task} 
                  onClick={() => setSelectedTask(task)}
                  onDecrypt={() => handleDecryptClick(task.id)}
                />
              ))}
            </div>
          </div>

          <div className="kanban-column">
            <div className="column-header">
              <h3>Done</h3>
              <span className="column-count">{doneTasks.length}</span>
            </div>
            <div className="tasks-list">
              {doneTasks.map(task => (
                <TaskCard 
                  key={task.id} 
                  task={task} 
                  onClick={() => setSelectedTask(task)}
                  onDecrypt={() => handleDecryptClick(task.id)}
                />
              ))}
            </div>
          </div>
        </div>
      </div>

      {showCreateModal && (
        <div className="modal-overlay">
          <div className="modal">
            <div className="modal-header">
              <h2>Create New Task</h2>
              <button onClick={() => setShowCreateModal(false)} className="close-btn">&times;</button>
            </div>
            <div className="modal-body">
              <div className="form-group">
                <label>Task Name</label>
                <input 
                  type="text" 
                  value={newTaskData.name}
                  onChange={(e) => setNewTaskData({...newTaskData, name: e.target.value})}
                  placeholder="Enter task name"
                />
              </div>
              <div className="form-group">
                <label>Description</label>
                <textarea 
                  value={newTaskData.description}
                  onChange={(e) => setNewTaskData({...newTaskData, description: e.target.value})}
                  placeholder="Enter task description"
                />
              </div>
              <div className="form-group">
                <label>Encrypted Reward (Integer)</label>
                <input 
                  type="number" 
                  value={newTaskData.encryptedValue}
                  onChange={(e) => setNewTaskData({...newTaskData, encryptedValue: e.target.value})}
                  placeholder="Enter reward value"
                />
                <div className="hint">This value will be encrypted with FHE</div>
              </div>
              <div className="form-group">
                <label>Category</label>
                <select 
                  value={newTaskData.category}
                  onChange={(e) => setNewTaskData({...newTaskData, category: e.target.value})}
                >
                  <option value="Development">Development</option>
                  <option value="Audit">Audit</option>
                  <option value="Research">Research</option>
                  <option value="Design">Design</option>
                </select>
              </div>
            </div>
            <div className="modal-footer">
              <button 
                onClick={createTask} 
                disabled={creatingTask || !newTaskData.name || !newTaskData.encryptedValue}
                className="submit-btn"
              >
                {creatingTask ? "Creating..." : "Create Task"}
              </button>
              <button 
                onClick={() => setShowCreateModal(false)}
                className="cancel-btn"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {selectedTask && (
        <div className="modal-overlay">
          <div className="modal">
            <div className="modal-header">
              <h2>Task Details</h2>
              <button onClick={() => setSelectedTask(null)} className="close-btn">&times;</button>
            </div>
            <div className="modal-body">
              <div className="task-detail">
                <div className="detail-row">
                  <span>Name:</span>
                  <strong>{selectedTask.name}</strong>
                </div>
                <div className="detail-row">
                  <span>Description:</span>
                  <p>{selectedTask.description}</p>
                </div>
                <div className="detail-row">
                  <span>Creator:</span>
                  <span>{selectedTask.creator.substring(0, 6)}...{selectedTask.creator.substring(38)}</span>
                </div>
                <div className="detail-row">
                  <span>Category:</span>
                  <span>{selectedTask.category}</span>
                </div>
                <div className="detail-row">
                  <span>Status:</span>
                  <span>{selectedTask.status}</span>
                </div>
                <div className="detail-row">
                  <span>Reward:</span>
                  <div className="reward-display">
                    {selectedTask.isVerified ? 
                      `${selectedTask.decryptedValue} (Decrypted)` : 
                      "🔒 Encrypted"
                    }
                    {!selectedTask.isVerified && isConnected && (
                      <button 
                        onClick={() => handleDecryptClick(selectedTask.id)}
                        disabled={isDecrypting}
                        className="decrypt-btn"
                      >
                        {isDecrypting ? "Decrypting..." : "Decrypt"}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
            <div className="modal-footer">
              <button onClick={() => setSelectedTask(null)} className="close-btn">Close</button>
            </div>
          </div>
        </div>
      )}

      {transactionStatus.visible && (
        <div className="transaction-modal">
          <div className="transaction-content">
            <div className={`transaction-icon ${transactionStatus.status}`}>
              {transactionStatus.status === "pending" && <div className="fhe-spinner"></div>}
              {transactionStatus.status === "success" && <div className="success-icon">✓</div>}
              {transactionStatus.status === "error" && <div className="error-icon">✗</div>}
            </div>
            <div className="transaction-message">{transactionStatus.message}</div>
          </div>
        </div>
      )}
    </div>
  );
};

const TaskCard: React.FC<{ 
  task: TaskData; 
  onClick: () => void; 
  onDecrypt: () => void; 
}> = ({ task, onClick, onDecrypt }) => {
  return (
    <div className="task-card" onClick={onClick}>
      <div className="task-header">
        <div className="task-category">{task.category}</div>
        <div className={`task-status ${task.status.toLowerCase().replace(' ', '-')}`}>
          {task.status}
        </div>
      </div>
      <div className="task-body">
        <h4>{task.name}</h4>
        <p className="task-description">{task.description}</p>
        <div className="task-meta">
          <div className="meta-item">
            <span>Created:</span>
            <span>{new Date(task.timestamp * 1000).toLocaleDateString()}</span>
          </div>
          <div className="meta-item">
            <span>Reward:</span>
            <span>{task.isVerified ? `${task.decryptedValue}` : "🔒 Encrypted"}</span>
          </div>
        </div>
      </div>
      <div className="task-footer">
        {!task.isVerified && (
          <button 
            onClick={(e) => {
              e.stopPropagation();
              onDecrypt();
            }}
            className="decrypt-btn"
          >
            Decrypt Reward
          </button>
        )}
        {task.isVerified && (
          <div className="verified-badge">✅ Verified</div>
        )}
      </div>
    </div>
  );
};

export default App;